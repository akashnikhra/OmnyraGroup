# Exam Portal access duration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Per-student 2/6-month access on Exam Portal invites, enforced by Supabase, set and extended from the admin Access page.

**Architecture:** Nullable `exam_invites.access_expires_at`; one SQL migration re-creates the access checks; a small pure-JS helper (`assets/access.js`, browser global + CommonJS) owns date math and bulk-row rules so it can be unit-tested in Node; admin/student pages call it.

**Tech Stack:** Static HTML/JS, Supabase (Postgres RPCs + RLS, Edge Function in Deno), Node 24 `node:test`, Python `unittest`.

**Spec:** `docs/superpowers/specs/2026-12-08-exam-access-duration-design.md`

## Global Constraints
- NULL `access_expires_at` = no limit; existing invites stay NULL (no backfill).
- Durations offered: `2`, `6` months, or `none`. Calendar months, end-of-month clamped (31 Aug + 6 → 28/29 Feb).
- Live invite = not revoked AND code active/unexpired AND (`access_expires_at` null OR > now()).
- New server error code: `ACCESS_EXPIRED`. Resuming an in-progress attempt is allowed after expiry; starting a new one is not.
- Bulk header `email,exam_code,access_months`; old `email,exam_code` still accepted.
- Migration file must be safe to re-run; the user runs it in Supabase before deploying pages.

## Review Focus
1. Admin re-adds an invite for an existing (email, code) pair without choosing a duration → existing end date must not be wiped to NULL.
2. Student whose only invites are expired logs in → clear "access ended on <date>" message, not a generic error.
3. Extend on an already-expired student → new end = today + N, not old end + N (still in the past).
4. Same email with invites of two different end dates (two purchases) → Extend only moves the rows sharing the clicked row's date.
5. Bulk file mixing new emails (need `access_months`) and existing ones (blank allowed) → per-row errors, valid rows untouched.

---

### Task 1: Access helper (date math + row rules)
**Files:** Create `Exam Portal/assets/access.js`; Test `Exam Portal/tools/access.test.mjs`
**Produces (on `window.OmnyraAccess` and `module.exports`):**
- `addMonths(date: Date, n: number) -> Date` (clamped)
- `parseMonths(v: string|number) -> 2|6|null|undefined` (`"none"` → null, blank → undefined, else throws `BAD_MONTHS`)
- `existingEnd(invites: Row[], email: string) -> string|null|undefined` — latest `access_expires_at` among that email's non-revoked rows; null if any such row has no limit; undefined if none.
- `resolveExpiry(months, existing, now: Date) -> string|null` — months 2/6 → ISO of addMonths(now); null → null; undefined → existing (throws `MONTHS_REQUIRED` when existing is undefined).
- `extendEnd(currentIso: string|null, n, now) -> string` — from max(now, current).
- `accessLabel(iso, now) -> {text, expired}`.
- [ ] Write `node:test` cases: 31 Aug 2026 + 6 → 28 Feb 2027; 15 Jan + 2 → 15 Mar; parseMonths("6")=6, ("none")=null, ("")=undefined, ("3") throws; existingEnd ignores revoked and other emails, returns null when a matching row is unlimited; resolveExpiry(undefined, undefined) throws MONTHS_REQUIRED; extendEnd(past, 2, now) = now+2; extendEnd(future, 6) = future+6.
- [ ] Run `node --test "Exam Portal/tools/access.test.mjs"` → FAIL (module missing). Implement. Re-run → PASS. Commit.

### Task 2: Database migration v4
**Files:** Create `Exam Portal/supabase/migration_exam_access_v4.sql`; Test `tests/test_exam_access.py`
- [ ] Test asserts the file contains: `add column if not exists access_expires_at timestamptz`; `ACCESS_EXPIRED`; `access_expires_at > now()` in `check_invite`, `start_attempt` guard and the "own codes read" policy; in `start_attempt` the resume-active-attempt block appears **before** the invite guard.
- [ ] Run `python -m unittest tests.test_exam_access` → FAIL. Write migration (re-create the three functions + policy from `migration_exam_access.sql` with the new condition; `validate_invite` raises `ACCESS_EXPIRED` when the matched invite's end ≤ now). Re-run → PASS. Commit.

### Task 3: Client data layer + student side
**Files:** Modify `assets/remote.js` (`listInvitesAdmin` select, `addInvites`, `myExamIds`, new `extendInvites`, new `myAccessUntil`), `assets/portal.js` (`ACCESS_EXPIRED` message), `student/login.html`, `student/index.html`.
- `addInvites(rows)` rows may carry `access_expires_at` (ISO|null|undefined). **undefined → column omitted from the upsert** (Review Focus 1).
- `extendInvites(ids: string[], iso: string) -> {count}` admin-only update.
- `myExamIds()` also drops invites whose `access_expires_at` ≤ now. `myAccessUntil() -> string|null` latest end among live invites.
- Login: when `checkInvite` is false, read own invites; if all have ended, show `Your access ended on <date>. Contact OMNyra to renew.` (Review Focus 2).
- Dashboard: `Access until <date>` line when `myAccessUntil()` is not null.
- [ ] Extend `tests/test_exam_access.py`: remote.js selects `access_expires_at`, exports `extendInvites` and `myAccessUntil`; portal.js maps `ACCESS_EXPIRED`; login.html contains "Contact OMNyra to renew". FAIL → implement → PASS. Commit.

### Task 4: Admin Access page
**Files:** Modify `admin/access.html`, `questions/template-invites.csv` (create if missing); load `../assets/access.js`.
- Single form `<select id="oneMonths">`: `""` (— pick duration —), `2`, `6`, `none`; option `same` ("Same as existing — ends <date>") injected and selected on email input when `existingEnd` is a date. Empty choice → error "Pick an access duration."
- Bulk: parse `access_months` (CSV + Excel); per row `resolveExpiry(parseMonths(v), existingEnd(invites, email), now)`; errors `access_months must be 2, 6 or none` / `access_months required for a new student` (Review Focus 5).
- Invites table: "Access until" column (`accessLabel`, `expired` badge) and per-row `Extend` → prompt "Extend by 2 or 6 months?" → `extendInvites(ids of same email & same end date, extendEnd(...))` (Review Focus 3, 4). colspan 7 → 8.
- [ ] Extend test: access.html loads access.js, has `oneMonths`, `access_months`, `data-extend`, header `Access until`; template header `email,exam_code,access_months`. FAIL → implement → PASS. Browser check of the page layout. Commit.

### Task 5: Edge function + docs
**Files:** `supabase/functions/send-invites/index.ts` (skip with `skipped_access_expired`), `Exam Portal/SUPABASE_SETUP.md` (migration v4 step).
- [ ] Test: index.ts contains `skipped_access_expired`; SUPABASE_SETUP.md mentions `migration_exam_access_v4.sql`. FAIL → implement → PASS. Full suite: `node --test "Exam Portal/tools/access.test.mjs"` and `python -m unittest tests.test_exam_access tests.test_mock_exams tests.test_promo`. Commit.
