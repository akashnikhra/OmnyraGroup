# Exam Portal — simpler access provisioning (admin "Grant access" flow)

Date: 2026-12-22 · Status: draft for approval · Scope: front end only

## Intent

Giving a student their mock exams takes too many steps today. The admin has to
create one exam code per exam, add one invite per exam (four AIGP mocks = four
form submissions), then go to the invites list and email each row, and later
extend or revoke one row at a time. The goal is for the admin to give one or many
students several exams **in one action**, manage each **student** (not each invite
row) in one place, and let students who already have access get newly published
AIGP mocks with **one reviewed click**, keeping their current end date.

## Hard constraint

**No backend changes** (the user's rule). No new tables, columns, migrations, RLS
policies, RPCs or Edge Function edits. Only `Exam Portal/admin/access.html`,
`Exam Portal/assets/access.js`, `Exam Portal/assets/remote.js` (client calls
only) and tests change. Everything uses the existing `exam_codes` and
`exam_invites` tables, the admin RLS, and the `send-invites` function as they are.

## Goals

1. **Grant access panel:** paste one or many emails, tick one or more exams (with a
   "select all published AIGP" group tick), pick a duration, and optionally send the
   invite email, all in one click. A preview shows "N students × M exams = K grants,
   E emails".
2. **No code management in the normal flow:** the admin picks exams, not codes. If a
   published exam has no active code, the page creates one (see Rules). The exam-codes
   table moves into a collapsed "Advanced: exam codes" section and still works as today.
3. **One invite email per student:** fixes the bug below.
4. **Students view** (replaces the per-invite table): one row per email showing exam
   chips, status, access end date and when they were last emailed. Actions: Add exams,
   Extend all, Revoke all, revoke or reinstate one exam (on its chip), Resend email.
5. **Excel/CSV upload with several exams per row:** the `exam_code` cell takes several
   values separated by `;`, plus the keyword `AIGP-ALL` (all published AIGP mocks).
   The old one-code-per-row files still work.
6. **Banner top-up:** on page load, if any student with live AIGP access is missing a
   published AIGP mock, show a banner listing the mock(s) and the student count, with
   "Review" (expands the names) and "Top up N students". Top-ups keep each student's
   current end date. Students whose access has ended, or whose AIGP invites are all
   revoked, get nothing.

7. **Every notification is a pop-up** (the user's rule). Success, info, warning and
   error messages appear as pop-up notifications, not as small inline help text.
   See "Pop-up notifications" below.

## Pop-up notifications

- **Today:** `P.toast()` in `assets/portal.js` shows one short pill at the bottom for
  2.6 s. Most of the Access page's messages (`oneOk`, `oneError`, `inviteStatus`,
  `emailStatus`, `codeError`) are inline text that is easy to miss.
- **New:** upgrade the shared `toast` into a notification stack in the top-right
  corner (full width at the top on mobile). Each notification has a type (success,
  info, warning, error) with its own colour and icon, a bold title, an optional
  detail line or short list (for example "3 failed: a@x.com (…)"), and a close button.
- **Timing:** success and info close after about 6 s, and the timer pauses while the
  pointer is over them. Warnings and errors stay until closed. At most 4 are shown;
  older ones drop off.
- **Accessibility:** `role="status"` for success/info and `role="alert"` for
  warning/error. Respects reduced motion. Readable in both light and dark themes.
- **Compatibility:** `P.toast(msg)` keeps working and shows an info notification, so
  every page that already calls it gets the new look. New call: `P.notify({ type,
  title, detail })`.
- **Scope:** every message on the admin pages (Access, Dashboard, Upload, Students,
  Login) moves to pop-ups. A form error also outlines the field at fault, so the admin
  can see where to fix it. Student pages keep their current messages but get the new
  toast look. Exam-in-progress pages are not touched, so students aren't distracted.
  *(My call; see Open points.)*
- Confirmations ("Revoke this student?") stay as dialogs that need an answer. They
  aren't notifications.

## Non-goals and anti-goals

- No automatic or background writes. Nothing changes until the admin clicks.
- No change to the student login or sign-up flow. Students still set a password with
  email + any one of their codes, then see every exam assigned to them.
- No emails for top-ups. Students already have access and see the new mock on their
  next login.
- Anti-goal: a grant that gives an expired student access again without the admin
  choosing a duration.
- Anti-goal: sending a student several invite emails, where each one breaks the link
  in the previous one.

## Bug this fixes (current behaviour)

`send-invites` handles each invite id separately. For an email with several invites
and no confirmed account, the second and later invites hit "already registered",
then the unconfirmed user is deleted and invited again. The student gets one mail
per exam, and only the last link works. "Email invite link to all listed" has the
same problem today. **Fix (client only):** send one invite id per email, choosing
that email's earliest-created live invite (not revoked, code active, access not ended).

## Rules

- **Exam families:** an exam's family is its id with the trailing `-<number>` removed
  (`aigp-practice-3` → `aigp-practice`). "AIGP" = family `aigp-practice`. Only
  **published** exams are grantable or offered for top-up.
- **Code for an exam:** use the exam's newest **active** code. If there is none and no
  paused code exists, create `<EXAM-ID-UPPERCASE>` (truncated to 32 characters, `-N`
  suffix on a clash) labelled "auto". If the exam's only codes are **paused**, treat it
  as deliberately blocked: do not create a code, show the exam as unavailable in the
  picker, and skip it in top-ups (listed in the review).
- **Durations in Grant access:** 2 months, 6 months, No limit, or "Keep each student's
  current end date". The last one is only valid for students with a live end date; new
  students in the batch are flagged in the preview and need a duration. These are the
  existing `resolveExpiry` and `existingEnd` rules, applied per email.
- **Choosing a duration for an existing student** sets the end date only on the new
  grants (same as today). The preview warns when a student's new end date differs from
  their existing one. *(Builder's call; see Open points.)*
- **Top-up eligibility:** a student is eligible for mock X when they have at least one
  AIGP invite that is not revoked, whose code is active, and whose access has not ended,
  and they have no invite for X (an existing **revoked** invite for X counts as having
  it, so a deliberate revoke is never undone). The new invite's end date = that
  student's latest live AIGP end date (null when any is no-limit), `status: invited`.
  `claim_invites` marks it registered on their next login.
- **Extend all:** applies to every non-revoked invite of that email. The new end =
  `extendEnd(latest current end, n)`, so an expired student gets n months from today.
  Hidden for no-limit students. Uses an inline 2/6 picker instead of `window.prompt`.
- **Revoke all / Reinstate:** a loop over the existing `setInviteStatus`, behind a
  confirm.
- **Loading all invites:** `listInvitesAdmin` stops at 1000 rows (and PostgREST caps
  responses at 1000). Add a client helper that pages with `.range()` until the list is
  complete. The Students view and the top-up must use the full list.

## Approaches considered

**Top-up**, which the user picked:
- **A. Banner with a reviewed one-click top-up (picked).** No surprise writes, and it
  also catches students added before a mock was published. It needs an admin to open
  the Access page after publishing.
- B. Fully automatic on page load. Nothing to remember, but it writes without a click,
  and a mock published by mistake reaches everyone. Rejected.
- C. A per-exam "Give to all AIGP students" button. Explicit, but nothing shows who is
  missing what. Rejected.

**Where the UI lives:** rework `admin/access.html` in place (picked), rather than a
new page. It keeps one Access destination in the nav and the existing helpers. The
`students.html` progress page is unchanged.

## Page layout (top to bottom)

1. Top-up banner (only when something is missing).
2. **Grant access**: emails, exam checklist grouped by family, duration, a "Send invite
   email now" checkbox (ticked by default), preview, and the Grant button. Bulk upload
   sits beside it (same card pair as today).
3. **Students**: search box, filter by exam, filter by status (invited / registered /
   expired / revoked), a row per student, and "Email invite to all listed (one per
   student)".
4. Collapsed **Advanced: exam codes**: today's table and create form, unchanged.

## Testing

- Pure logic goes in `assets/access.js` with node tests in `tools/access.test.mjs`:
  `examFamily`, `pickCodeForExam`, `autoCodeName`, `groupByStudent`,
  `topUpCandidates`, `oneInvitePerEmail`, and parsing `;`/`AIGP-ALL` cells.
- Manual check in the browser against the dev server with a test admin. The existing
  Playwright suite must stay green.

## Left to the builder

Exact copy and styling (reuse `portal.css` classes), chip design, how the preview
table looks, and chunk sizes for writes and emails (the function takes at most 200
ids per call, so chunk at ≤200).

## Open points (my calls — check while reading)

- An explicit duration for an existing student changes only the new grants, with a
  warning in the preview (it does not move their existing end date).
- An auto-created code is named after the exam id, e.g. `AIGP-PRACTICE-5`.
- Revoked invites block a top-up for that mock.
- Pop-ups cover every admin page. Student pages only get the new look for messages
  that are already toasts, and exam-in-progress pages are left alone.
