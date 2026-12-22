# Student Sign-in Simplification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The student sign-in page opens on one Sign in form. First-time students are sent to their invite
email, the exam-code form is a hidden fallback, every failure gives a clear next step, and every message is
a pop-up.

**Architecture:** Front-end only. The work is a rework of the markup and inline module script in
`Exam Portal/student/login.html`, plus one CSS rule in the shared `portal.css`. Everything else uses the
existing `OmnyraRemote` (R), `OmnyraPortal` (P: `notify`, `friendlyError`, `saveStudent`, `nowIso`,
`loadCatalog`) and `OmnyraAccess` (A: `isEmail`, `fmtDate`) calls.

**Tech Stack:** Static HTML/JS, the Supabase JS v2 client through `assets/remote.js`, and Python
`unittest` static checks.

**Spec:** `docs/superpowers/specs/2026-12-22-student-login-simple-design.md`

## Global Constraints
- No backend changes: nothing under `Exam Portal/supabase/` changes (no schema, RPC, RLS, Edge Function or
  email template).
- Admin pages are not touched. The only shared change is the password-input CSS rule.
- Every error, success and info message uses `P.notify({ type, title, detail })`. The field at fault gets
  the `field-invalid` class. No inline message `<p>` elements.
- The sender name is shown as `omnyra.training@gmail.com`.
- Exact copy:
  - fallback link: "No invite email? Set up with your exam code"
  - first-time box: "Accept invitation"
  - button: "Email me a set-password link"
  - no-access pop-up: "This email has no exam access. Ask OMNyra to add you."
  - wrong-password pop-up: "Wrong password, or you haven't set one yet."
- Returning students get no extra step: email and password are on the same form.

## Review Focus
1. **Invite-link arrival with a live session** (`?invited=1`). The "You're invited" set-password card
   must still win over the new Sign in default. Pinned in Task 2
   (`test_invite_and_recovery_paths_kept`).
2. **A `check_invite` network error after a failed login.** Expected: the plain "Wrong email or
   password." pop-up, never an uncaught error or a blank page. Pinned in Task 2
   (`test_check_invite_failure_falls_back`).
3. **A double-click on Sign in or on Email me a set-password link.** Expected: one request. The button is
   disabled before the first `await`. Pinned in Task 2 (`test_buttons_disabled_before_await`).
4. **Backend not configured (local mode).** Expected: the fields are disabled, a warning pop-up is shown,
   and the "Continue to exams" link stays. Pinned in Task 2 (`test_local_mode_kept`).
5. **A `?examCode=` link from an old invite email.** Expected: the code is pre-filled in the fallback
   form, and the page still opens on Sign in. Pinned in Task 2 (`test_exam_code_prefills_fallback`).

---

### Task 1: Styled password inputs

**Files:**
- Modify: `Exam Portal/assets/portal.css` (the field rule, about line 151)
- Test: `tests/test_student_login.py` (new)

**Interfaces:**
- Produces: the `.pass-wrap` (relative container) and `.pass-toggle` (eye button, absolutely placed on
  the right of the input) classes, used by Task 2.

- [ ] **Step 1: Write the failing test** `StudentLoginCssTests.test_password_inputs_styled`. It asserts
  that the shared field rule's selector list contains `input[type="password"]`, and that `.pass-wrap`
  and `.pass-toggle` rules exist in `portal.css`.
- [ ] **Step 2: Run** `python -m unittest tests.test_student_login -v`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Add `input[type="password"]` to the field selector list.
  - Add `.pass-wrap { position: relative; }`.
  - Add `.pass-wrap input { padding-right: 44px; }`.
  - Add `.pass-toggle`: absolute at `right: 8px`, vertically centred, a ghost button 32 px square.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(exam-portal): style password inputs, add show/hide toggle styles`.

### Task 2: Sign-in page rework

**Files:**
- Modify: `Exam Portal/student/login.html`
- Test: `tests/test_student_login.py`

**Interfaces:**
- Consumes:
  - Task 1's classes
  - `R.signInWithPassword(email, pass)`
  - `R.checkInvite(email) → boolean`
  - `R.signUpWithPassword(email, code, pass, redirect)`
  - `R.resendConfirmation(email, redirect)`
  - `R.sb.auth.resetPasswordForEmail(email, { redirectTo: base + "?recovery=1" })`
  - `R.sb.auth.updateUser`, `R.isAdmin`, `R.myExpiredAccess`, `R.claimInvites`, `R.myInvites`
  - `A.isEmail(text) → boolean`
- Produces, as element ids:
  - `loginForm`: visible on load
  - `setupForm`: has `hidden` on load
  - `firstTimeBox`
  - `showSetupLink`, `backToSignIn`
  - `forgotBtn`
  - `setPassLinkBtn`: hidden until needed
  - `resendBtn`: hidden until needed
  - `expiredEmail`, `expiredSendBtn`: on the expired-invite card
  - `data-toggle-pass="<input id>"`: on each eye button

- [ ] **Step 1: Write the failing tests** in `StudentLoginPageTests`, all static checks on
  `student/login.html`:
  - `test_opens_on_sign_in`: `id="loginForm"` has no `hidden` attribute; `id="setupForm"` has one. Neither
    `tabSetup` nor `tabLogin` is in the page.
  - `test_first_time_box_and_fallback`: `id="firstTimeBox"` contains "Accept invitation" and
    `omnyra.training@gmail.com`. `id="showSetupLink"` has the text "No invite email? Set up with your
    exam code". `id="backToSignIn"` exists.
  - `test_smart_errors_after_failed_login`:
    - the login submit handler contains `R.checkInvite(`
    - the copy "This email has no exam access. Ask OMNyra to add you." is present
    - the copy "Wrong password, or you haven't set one yet." is present
    - `id="setPassLinkBtn"` has the text "Email me a set-password link"
  - `test_check_invite_failure_falls_back`: the `R.checkInvite(` call sits inside a `try` whose `catch`
    leads to "Wrong email or password."
  - `test_buttons_disabled_before_await`: in the handlers for `loginForm` submit, `setPassLinkBtn`,
    `forgotBtn`, `resendBtn` and `expiredSendBtn`, the text `.disabled = true` appears before the first
    `await`.
  - `test_popups_only`:
    - no `<p|div|span>` has an id ending in `Error`, `Sent` or `Status`
    - `class="error-text"` is absent
    - `P.notify(` appears at least 8 times
    - `.textContent =` is never written to a message element; `modeNote` is removed
  - `test_no_fake_password_dots`: `placeholder="••••••••"` is absent, and there are at least 4
    `data-toggle-pass=`.
  - `test_invite_and_recovery_paths_kept`: `inviteMode`, `recoveryMode`, `PASSWORD_RECOVERY`,
    `showInviteCard(` and `inviteSetBtn` are present. `expiredEmail` and `expiredSendBtn` are present.
  - `test_local_mode_kept`: `R.mode() !== "remote"` and "Continue to exams" are present.
  - `test_exam_code_prefills_fallback`: `getElementById('setupCode')` is assigned from `examCode`.
- [ ] **Step 2: Run** `python -m unittest tests.test_student_login -v`. Expected: the 10 page tests FAIL.
- [ ] **Step 3: Implement the markup.**
  - Hero h1 "Sign in to your OMNyra exams" and one sub-line.
  - One card with:
    - `loginForm`: email, then a password field in a `.pass-wrap` with an eye button
    - a row with Sign in and the `forgotBtn` link-button
    - `setPassLinkBtn` and `resendBtn`, both hidden
    - `firstTimeBox`
  - `setupForm`, hidden, with `backToSignIn`.
  - Password placeholders are empty, and each password field has an eye button.
  - Remove the tabs, `modeNote` and every inline message `<p>`.
- [ ] **Step 4: Implement the script.** Keep the existing flows and change only these rules (spec Rules
  1–9):
  - **Messages:** every former `textContent` message becomes a `P.notify` call. Use a helper
    `fieldError(el, title, detail)` that adds `field-invalid` and shows an error pop-up; typing in the
    field removes the class.
  - **Login failure:**
    - `/Invalid login credentials/` → `try { ok = await R.checkInvite(email) } catch { ok = null }`.
    - `ok === false` → the no-access pop-up.
    - `ok === true` → the wrong-password pop-up, and show `setPassLinkBtn`.
    - `null` → "Wrong email or password."
    - `/Email not confirmed/` → an error pop-up, and show `resendBtn`.
  - **`sendSetPasswordLink(email)`:** shared by `forgotBtn`, `setPassLinkBtn` and `expiredSendBtn`. It
    calls `resetPasswordForEmail` with `?recovery=1` and shows the success pop-up "Set-password link
    sent from omnyra.training@gmail.com". It has a 60 s cooldown on the button that was clicked.
  - **`showSetupLink`:** copies the login email into `setupEmail`, hides `loginForm` and `firstTimeBox`,
    and shows `setupForm`. `backToSignIn` reverses this.
  - **Setup submit:**
    - success → a success pop-up "Check your inbox: click the confirmation link from
      omnyra.training@gmail.com, then sign in", then back to Sign in with the email kept.
    - "already registered" → back to Sign in with the email kept, an info pop-up, and show
      `setPassLinkBtn`.
  - **Expired invite card:** `expiredEmail` and `expiredSendBtn`, which call `sendSetPasswordLink`.
  - **Eye buttons:** toggle the `type` of the input named by `data-toggle-pass` between `password` and
    `text`, and update the button's `aria-label` ("Show password" / "Hide password").
  - **Unchanged:** the invite card, the recovery path, the post-login gates, local mode and the
    `?error=` handling. The `?error=` handling now uses a pop-up.
- [ ] **Step 5: Run** `python -m unittest discover tests -v` and
  `node --test "Exam Portal/tools/access.test.mjs"`. Expected: all pass.
- [ ] **Step 6: Commit** `feat(exam-portal): simpler student sign-in - one form, invite-link first, code
  form as fallback`.

### Task 3: Browser verification

- [ ] **Step 1:** Serve the worktree (the `grant-access-worktree` launch config on port 8125). Load
  `student/login.html` with a stub `window.OmnyraRemote` injected before `config.js`, the same way the
  admin harness did. The stub has `mode: () => "remote"`, `getSession → null`, and recorded calls.
- [ ] **Step 2:** Check each of these and record the result:
  - the page opens on Sign in
  - a wrong password with `checkInvite = true` shows the wrong-password pop-up and `setPassLinkBtn`
  - `checkInvite = false` shows the no-access pop-up
  - `checkInvite` throwing shows "Wrong email or password."
  - the fallback link opens the code form with the email copied
  - an already-registered sign-up goes back to Sign in and offers the link
  - the eye button toggles the password
  - `?invited=1` with no session shows the expired card, and `expiredSendBtn` calls the reset
  - light and dark screenshots of the page
- [ ] **Step 3:** Confirm `git diff --name-only origin/main -- "Exam Portal/supabase"` is empty.
