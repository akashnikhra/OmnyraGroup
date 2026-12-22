# Exam Portal: Grant Access Flow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the admin give one or many students several exams in one action, manage access per student, top up newly published AIGP mocks from a reviewed banner, and see every message as a pop-up notification, with no backend changes.

**Architecture:** Pure rules go in `Exam Portal/assets/access.js` (UMD, unit-tested with `node --test`). Client data calls go in `assets/remote.js`, using the existing tables, RLS and `send-invites` only. `admin/access.html` is reworked in place: top-up banner → Grant access + bulk upload → Students → collapsed Advanced: exam codes. The shared toast in `assets/portal.js` becomes a notification stack used by every admin page.

**Tech Stack:** Static HTML + vanilla JS, Supabase JS v2 (already loaded by `remote.js`), SheetJS (already on the page), Node `node:test`, Python `unittest` static checks.

**Spec:** `docs/superpowers/specs/2026-12-22-exam-access-grant-flow-design.md`

## Global Constraints

- **No backend changes.** Do not touch `Exam Portal/supabase/**` (SQL, policies, RPCs, `functions/send-invites`).
- `send-invites` takes at most 200 ids per call. Send at most one id per email.
- Code format stays `^[A-Z0-9][A-Z0-9-]{3,31}$`. Auto codes are labelled `auto`.
- AIGP family id = `aigp-practice`. Only `status === "published"` exams are grantable or offered for top-up.
- Durations: `2`, `6`, `none` (no limit), `keep` (each student's current end date). Use the existing `addMonths`, `existingEnd`, `resolveExpiry` and `extendEnd`.
- Notifications: success/info close after 6000 ms (paused on hover). Warning/error stay until closed. At most 4 visible. `role="status"` for success/info, `role="alert"` for warning/error. Honour `prefers-reduced-motion`. `P.toast(msg)` keeps working.
- Exam-taking pages (`student/exam.html`, `exam.html`) are not modified.
- Leave the unrelated working-tree changes alone (`Exam Portal/questions/manifest.json`, `aigp-practice-5..8*.json`, `.impeccable/`, `.superpowers/`, `docs/seo/...`, `docs/superpowers/plans/2026-10-03-aigp-mocks.md`). Commit only the paths each task names.

## Review Focus

1. **Messy pasted emails** (mixed case, spaces, duplicates, `;`/newline separated). Expected: one grant per unique lowercase email, with invalid entries listed. Pinned in Task 1 (`parseEmails`).
2. **"Keep current end date" for a student whose access has ended.** Expected: an error for that email ("needs a duration"), never a silent re-grant. Pinned in Task 1 (`planGrant`).
3. **A no-limit student in a top-up.** Expected: the new invite gets `access_expires_at: null`, not a date. Pinned in Task 1 (`topUpCandidates`).
4. **More than 1000 invites.** Expected: the Students view and the top-up see every row. Pinned in Task 3 (static test that `listAllInvitesAdmin` uses `.range(`).
5. **Re-clicking Grant after a partial failure.** Expected: no duplicates (the upsert on `email,exam_code`), and existing end dates are untouched when the mode is `keep`. Pinned in Task 1 (`planGrant` returns the existing end for `keep`) and Task 4 (static test that Grant goes through `R.addInvites`).

---

### Task 0: Branch and spec commit

- [ ] **Step 1:** From `F:\OmnyraGroup`: `git worktree add -b feat/admin-grant-access <worktree> feat/exam-access-duration (done by controller; main lacks access.js)`. Expected: switched; the unrelated working-tree changes carry over untouched.
- [ ] **Step 2:** `git add -- "docs/superpowers/specs/2026-12-22-exam-access-grant-flow-design.md" "docs/superpowers/plans/2026-12-22-exam-access-grant-flow.md"` and commit only those paths: `docs(exam-portal): grant-access flow design + plan`.

### Task 1: Access rules in `access.js`

**Files:**
- Modify: `Exam Portal/assets/access.js` (add the functions below to `api`)
- Test: `Exam Portal/tools/access.test.mjs`

**Interfaces (Produces).** Types: `Invite = {id, email, exam_code, exam_id, status, access_expires_at, created_at, emailed_at}`, `Code = {code, exam_id, active, expires_at, created_at}`, `Exam = {id, title, status}`.
- `examFamily(examId: string) -> string`: strips a trailing `-<digits>`.
- `codesByCode(codes: Code[]) -> {[code]: Code}`
- `isLiveInvite(inv: Invite, byCode, now: Date) -> boolean`: not revoked, code active and unexpired, access null or after now.
- `pickCodeForExam(codes: Code[], examId, now) -> {code} | {blocked: true} | null`: newest active, unexpired code. If only paused/expired codes exist → `{blocked:true}`. If none → `null`.
- `autoCodeName(examId, taken: string[]) -> string`: uppercase, non `[A-Z0-9-]` → `-`, sliced to 32; on a clash, `base.slice(0, 32 - suffix.length) + "-2"`, then `-3`, and so on.
- `parseEmails(text) -> {emails: string[], invalid: string[]}`: split on `/[\s,;]+/`, trim, lowercase, de-duplicate in order.
- `parseExamCell(cell, {codes, exams}) -> {examIds: string[], unknown: string[]}`: split on `/[;|,]/`. Token `AIGP-ALL` (case-insensitive) → every published exam with family `aigp-practice`. A token equal to a code (case-insensitive) → `code.exam_id`. A token equal to an exam id → that id. Results are de-duplicated.
- `planGrant({emails, examIds, mode, known: Invite[], now}) -> {rows: [{email, exam_id, access_expires_at}], errors: [{email, msg}], warnings: [{email, msg}]}`. `mode` ∈ `2|6|null|"keep"`. For `keep`: the end is `existingEnd(known, email, now)`; `undefined` → error `"needs a duration (no current access)"`. For explicit modes: one end per email from `resolveExpiry`. When the student's `existingEnd` is defined and differs → warning `"new exams end <fmtDate>; current exams end <fmtDate | No limit>"`.
- `groupByStudent(invites, byCode, now) -> [{email, invites, status, accessUntil, emailedAt}]`, sorted by email. `status`: all revoked → `"revoked"`; no live invite → `"expired"`; any live invite `registered` → `"registered"`; else `"invited"`. `accessUntil` = `existingEnd` over the live invites (`null` = no limit). `emailedAt` = latest `emailed_at` or `null`.
- `topUpCandidates({invites, codes, exams, family = "aigp-practice", now}) -> [{exam_id, title, blocked, students: [{email, access_expires_at}]}]`: only published exams of the family that at least one eligible student lacks. A student is eligible when they have ≥1 live invite in the family and no invite (of any status) for that exam. `access_expires_at` = the student's latest live end in the family, or `null` if any of them has no limit. `blocked` = `pickCodeForExam(...)` returned `{blocked:true}`.
- `oneInvitePerEmail(invites, byCode, now) -> string[]`: for each email, the id of its earliest-created live invite.

- [ ] **Step 1: Write failing tests** in `access.test.mjs` (TZ is already IST). Use `now = d("2027-01-10T06:00:00Z")`:
  - `examFamily("aigp-practice-12") === "aigp-practice"`; `examFamily("grc-fundamentals") === "grc-fundamentals"`.
  - `autoCodeName("aigp-practice-5", []) === "AIGP-PRACTICE-5"`; `autoCodeName("aigp-practice-5", ["AIGP-PRACTICE-5"]) === "AIGP-PRACTICE-5-2"`; the result of a 40-char id has length ≤ 32 and matches the code regex.
  - `pickCodeForExam`: newest active of two → that code. Only a paused code → `{blocked:true}`. None → `null`. An active code with a past `expires_at` counts as blocked.
  - `parseEmails(" A@x.com;a@x.com\nb@y.com, bad ")` → `emails: ["a@x.com","b@y.com"]`, `invalid: ["bad"]`.
  - `parseExamCell("aigp-all; GRC-AUG-01", ctx)` → the published AIGP ids plus `grc-fundamentals`. Drafts are excluded. `"NOPE"` → `unknown: ["NOPE"]`.
  - `planGrant` `keep`: a student with a live end of 17 Feb 2027 → rows carry that ISO. A student whose only invite ended 1 Jan 2027 → error `"needs a duration (no current access)"`, no rows.
  - `planGrant` mode `6` for a student with an existing end → rows end `addMonths(now,6)`, plus one warning containing `"current exams end"`.
  - `topUpCandidates`: student S1 (aigp-practice-1, ends 17 Feb 2027) and S2 (aigp-practice-1, no limit) lack the published aigp-practice-5. S3 is expired. S4 has a revoked invite for -5. Expect one entry for -5 with students S1 (`"2027-02-17…"`) and S2 (`null`); S3 and S4 are absent. A draft aigp-practice-6 is absent.
  - `groupByStudent`: one revoked plus one live registered → `"registered"`. Only expired → `"expired"`.
  - `oneInvitePerEmail`: an email with three live invites → exactly one id (the earliest `created_at`). Revoked invites are never picked.
- [ ] **Step 2:** Run `node --test "Exam Portal/tools/access.test.mjs"`. Expected: the new tests FAIL (`is not a function`).
- [ ] **Step 3:** Implement the functions above in `access.js` (no DOM, no network) and add them to `api`.
- [ ] **Step 4:** Run the same command. Expected: all tests PASS.
- [ ] **Step 5:** Commit `access.js` and `access.test.mjs`: `feat(exam-portal): access rules for multi-exam grants and top-ups`.

### Task 2: Pop-up notification stack

**Files:**
- Modify: `Exam Portal/assets/portal.js` (`toast` → wrapper; add `notify`, `dismissNotify`)
- Modify: `Exam Portal/assets/portal.css` (replace the `.toast` block with `.notify-stack` and `.notify` styles for light and dark themes, plus reduced motion)
- Test: `tests/test_exam_access_grant.py` (new, same `read()` helper style as `tests/test_exam_access.py`)

**Interfaces (Produces):**
- `P.notify({type: "success"|"info"|"warning"|"error", title: string, detail?: string | string[], timeout?: number}) -> string` (the id). Creates `<div class="notify-stack" aria-live="polite">` on first use, appended to `body`. Each item is `.notify.notify-<type>` with an icon, a `<strong>` title, the detail (`<ul>` when it is an array), and a `<button class="notify-close" aria-label="Dismiss">`.
- `P.dismissNotify(id)`
- `P.toast(msg)` → `notify({type:"info", title: msg})`. Existing `#toast` elements become unused; leave them in the markup (harmless).

- [ ] **Step 1:** Write a failing static test `NotifyTests`: `portal.js` contains `function notify(`, `notify: notify`, `role`, `"alert"`, and `6000`; `portal.css` contains `.notify-stack`, `.notify-error` and `prefers-reduced-motion`.
- [ ] **Step 2:** Run `python -m unittest tests.test_exam_access_grant -v` from `F:\OmnyraGroup`. Expected: FAIL.
- [ ] **Step 3:** Implement as in Interfaces: max 4 visible (the oldest drops off), the timer pauses on hover, warnings and errors have no auto-close, text goes in via `textContent`, and the stack sits top-right (full width at the top under 600px).
- [ ] **Step 4:** Rerun. Expected: PASS. Then check in the browser: start `python -m http.server 8123 --directory "F:/OmnyraGroup"`, open `http://localhost:8123/Exam%20Portal/admin/login.html`, run `OmnyraPortal.notify({type:'error',title:'Test',detail:['a','b']})` and one success in the console, and screenshot both themes.
- [ ] **Step 5:** Commit `portal.js`, `portal.css` and `tests/test_exam_access_grant.py`: `feat(exam-portal): pop-up notification stack`.

### Task 3: Client data helpers in `remote.js`

**Files:**
- Modify: `Exam Portal/assets/remote.js` (add the functions below and export them in `window.OmnyraRemote`)
- Test: `tests/test_exam_access_grant.py`

**Interfaces:**
- Consumes: `OmnyraAccess.pickCodeForExam`, `autoCodeName` (Task 1).
- Produces:
  - `listAllInvitesAdmin() -> Invite[]`: same select as `listInvitesAdmin`, looping `.range(from, from + 999)` until a page has fewer than 1000 rows.
  - `ensureCodesForExams(examIds: string[]) -> {map: {[examId]: code}, created: string[], blocked: string[]}`: one `listExamCodes()`, then per exam `pickCodeForExam`. For `null`, call `createExamCode({code: autoCodeName(id, taken), examId: id, label: "auto"})`. For `{blocked}`, add to `blocked`.
  - `sendInviteEmailsChunked(ids: string[]) -> {results}`: calls `sendInviteEmails` in chunks of 200 and concatenates the results.

- [ ] **Step 1:** Write a failing static test: `remote.js` defines all three, `listAllInvitesAdmin` contains `.range(`, `ensureCodesForExams` contains `label: "auto"`, and all three appear in the `window.OmnyraRemote = {` export block. No file under `Exam Portal/supabase/` is in `git diff --name-only feat/exam-access-duration` (run via `subprocess`).
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `python -m unittest tests.test_exam_access tests.test_exam_access_grant -v`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(exam-portal): paged invites, auto exam codes, chunked invite email`.

### Task 4: Grant access panel and multi-exam bulk upload

**Files:**
- Modify: `Exam Portal/admin/access.html` (replace the "Single invite" card and the bulk handlers; move the code section into `<details id="advancedCodes">` at the bottom)
- Modify: `Exam Portal/questions/template-invites.csv` (add the example row `student2@example.com,AIGP-ALL,6` and a comment line explaining `;` and `AIGP-ALL`)
- Modify: `tests/test_exam_access.py` `AdminPageTests` (update assertions for the removed `oneMonths` select: duration is now `name="grantMonths"` radios with values `2`, `6`, `none`, `keep`)
- Test: `tests/test_exam_access_grant.py`

**Interfaces:**
- Consumes: `A.parseEmails`, `A.planGrant`, `A.parseExamCell`, `A.oneInvitePerEmail`, `A.codesByCode` (Task 1). `R.ensureCodesForExams`, `R.invitesForEmails`, `R.addInvites`, `R.sendInviteEmailsChunked`, `R.listAllInvitesAdmin` (Task 3). `P.notify` (Task 2).
- Element ids: `grantEmails` (textarea), `grantExams` (checkbox list grouped by `examFamily`, each family with a "select all" checkbox `data-family`, and blocked exams disabled with the note "code paused"), radios `name="grantMonths"`, `grantSendEmail` (checkbox, ticked), `grantPreview`, `grantBtn`.

- [ ] **Step 1:** Write failing static tests: the ids above exist. `access.html` calls `A.planGrant(`, `R.ensureCodesForExams(`, `R.addInvites(` and `A.oneInvitePerEmail(`. It has no `getElementById('oneOk')` or `'oneError'`. The bulk parser calls `A.parseExamCell(`. The template contains `AIGP-ALL`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. Preview (live on input): "N students × M exams = K grants · E invite emails", with `planGrant` errors and warnings listed. Grant:
  1. `ensureCodesForExams`
  2. Map rows to `{email, exam_code: map[exam_id], access_expires_at}`
  3. `addInvites`
  4. If emailing: `listAllInvitesAdmin` → `oneInvitePerEmail` filtered to the granted emails → `sendInviteEmailsChunked`

  Report each stage with `P.notify` (success summary; an error with a detail list for failures). Outline invalid fields with the class `field-invalid` (add it to `portal.css`). Bulk: each row's `exam_code` cell goes through `parseExamCell`, then one `planGrant` per distinct (`access_months`) group, and the same write path.
- [ ] **Step 4:** Run both Python suites and the node suite. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(exam-portal): Grant access panel with multi-exam grants and one email per student`.

### Task 5: Students view

**Files:**
- Modify: `Exam Portal/admin/access.html` (replace the "3 · Invites" section)
- Modify: `tests/test_exam_access.py` `AdminPageTests.test_list_column_and_extend` (now asserts `<th>Access until</th>`, `data-extend-all`, `R.extendInvites(`, and that Extend is hidden when `accessUntil === null` or the status is `revoked`; drop the `colspan` assertions)
- Test: `tests/test_exam_access_grant.py`

**Interfaces:**
- Consumes: `A.groupByStudent`, `A.extendEnd`, `A.oneInvitePerEmail`, `R.listAllInvitesAdmin`, `R.extendInvites`, `R.setInviteStatus`, `R.sendInviteEmailsChunked`.
- Columns: Student · Exams (chips; chip button `data-revoke-one` / `data-reinstate-one`) · Status · Access until · Emailed · Actions (`data-add-exams` pre-fills `grantEmails` and scrolls to the panel; `data-extend-all` opens an inline 2/6 select plus Apply; `data-revoke-all`; `data-reinstate-all`; `data-resend`). Filters: `studentSearch`, `studentExam`, `studentStatus`. Bulk button: `emailAllBtn` → `oneInvitePerEmail` over the filtered students.
- Extend all: `extendInvites(non-revoked ids of that email, extendEnd(latest current end, n))`.

- [ ] **Step 1:** Write failing static tests for the data attributes and the filter ids above, that `emailAllBtn`'s handler uses `A.oneInvitePerEmail(`, and that there is no `window.prompt(`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. Confirms (`window.confirm`) stay for Revoke all and the bulk email; every result goes through `P.notify`.
- [ ] **Step 4:** Run all suites. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(exam-portal): per-student access view`.

### Task 6: Top-up banner

**Files:**
- Modify: `Exam Portal/admin/access.html` (a `<section id="topUpBanner" hidden>` above Grant access)
- Test: `tests/test_exam_access_grant.py`

**Interfaces:**
- Consumes: `A.topUpCandidates`, `R.ensureCodesForExams`, `R.addInvites`, `R.listAllInvitesAdmin`.
- Banner copy: `"<Mock title> was published. <n> students with live AIGP access don't have it."` (one line per exam), buttons `topUpReview` (toggles a name list) and `topUpBtn` (`"Top up <total> grants"`). Blocked exams are listed as "skipped — code paused".

- [ ] **Step 1:** Write failing static tests: `topUpBanner`, `topUpBtn`, `A.topUpCandidates(`; the top-up handler does not call `sendInviteEmails` (no emails for top-ups); a `window.confirm(` sits before the write.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. Compute on boot and after every write. On click: confirm, `ensureCodesForExams` (non-blocked exams), then `addInvites` with each student's `access_expires_at` exactly as returned. Then `notify` success, refresh, and hide the banner when nothing is missing.
- [ ] **Step 4:** Run all suites. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(exam-portal): banner top-up of new AIGP mocks`.

### Task 7: Pop-ups on the other admin pages

**Files:**
- Modify: `Exam Portal/admin/login.html` (`loginError`, `loginSent`), `admin/upload.html` (`csvStatus`, `publishStatus`), `admin/index.html` and `admin/students.html` (load and error lines), and `admin/access.html` (any remaining inline status)
- Test: `tests/test_exam_access_grant.py`

- [ ] **Step 1:** Write a failing static test: in each of the five admin pages, every `.textContent =` assignment to an element whose id ends in `Error`, `Status`, `Sent` or `Ok` is gone (regex). Each page calls `P.notify(`.
- [ ] **Step 2:** Run the test. Expected: FAIL.
- [ ] **Step 3:** Replace those writes with `P.notify` (error for failures, success for completions, info for neutral). Keep the hero `sessionLine` and the table "meta" counters (they are labels, not notifications). Add `field-invalid` to the input at fault for form errors. Remove the now-empty `<p>` elements.
- [ ] **Step 4:** Run all suites. Expected: PASS. Run `npx playwright test` from `F:\OmnyraGroup\Website`. Expected: no new failures.
- [ ] **Step 5:** Commit: `feat(exam-portal): admin messages as pop-up notifications`.

### Task 8: Final verification

- [ ] **Step 1:** `node --test "Exam Portal/tools/access.test.mjs"`, `python -m unittest discover tests -v` and `npx playwright test` (in `Website`). Expected: all PASS.
- [ ] **Step 2:** `git diff --name-only feat/exam-access-duration -- "Exam Portal/supabase"`. Expected: empty.
- [ ] **Step 3:** Browser: serve `F:/OmnyraGroup`, open `admin/access.html`. Without an admin session the page redirects to login; check there that the error notification renders. Live grant, top-up and email flows need the user's admin sign-in, so ask them to sign in in the browser pane, or report these as not verified.
