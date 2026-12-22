# Student sign-in: simpler and less confusing (design)

Date: 2026-12-22. Page: `Exam Portal/student/login.html`. Status: awaiting approval.

## Why
The student sign-in page always opens on "First time: set password", although most visits are returning
students. The first-time form asks for an exam code that students rarely have to hand. Invited students
who use the form instead of their invite link hit "This email already has an account". Messages are small
inline text. The goal is fewer "I can't log in" moments.

## Goals
- Returning students see **Sign in** (email + password) straight away.
- First-time students are pointed to the one path that works for them: the **invite email link**.
- The exam-code form stays as a **fallback**, out of the way.
- Every wrong turn ends in a clear next step, never a dead end.
- Every message is a pop-up (the user's standing rule).

## Non-goals and anti-goals
- **No backend changes:** no Supabase schema, RPCs, RLS, Edge Functions or email templates. Only existing
  calls are used: `signInWithPassword`, `check_invite`, `signUpWithPassword`, `resetPasswordForEmail`,
  `resend` and `updateUser`.
- Admin pages are not touched.
- Anti-goal: an extra step for returning students (for example, an email-only first screen).

## Approaches considered
1. **Only make Log in the default tab.** This is the smallest change, but it keeps the confusing two-tab
   layout and the code form as the main first-time path.
2. **Email-first card:** email → Continue → the page checks access → password. It is clear, but it adds a
   click for every returning student and confuses some password managers.
3. **Chosen: one Sign in form, with smart errors and a hidden fallback.** Email and password appear
   together as a normal login. When a login fails, the page uses `check_invite` to explain why. A
   "First time here?" box sends new students to their invite email. The code form opens only from a
   link. This keeps the email-first idea's helpful messages without its extra step for returning
   students. *(My call: this refines the "email first" idea discussed in chat.)*

## What the student sees

```
Sign in to your OMNyra exams
┌──────────────────────────────────────────────┐
│ Email     [ you@example.com              ]   │
│ Password  [                          ] 👁    │
│ [ Sign in ]                Forgot password?  │
├──────────────────────────────────────────────┤
│ First time here?                             │
│ Open the invite email from                   │
│ omnyra.training@gmail.com and click          │
│ "Accept invitation" to set your password.    │
│ No invite email? Set up with your exam code →│
└──────────────────────────────────────────────┘
```

### Rules
1. **Sign in.** Valid email and password → the existing post-login checks (admin redirect, live
   access, claim invites) → exam list. No change there.
2. **Wrong password or no account.** On "Invalid login credentials" the page calls `check_invite(email)`:
   - no access → error pop-up: "This email has no exam access. Ask OMNyra to add you."
   - has access → error pop-up: "Wrong password, or you haven't set one yet." The page then shows an
     **Email me a set-password link** button (the existing reset flow).
3. **Email not confirmed** → error pop-up and a **Resend confirmation email** button. This is today's
   logic, made visible.
4. **Forgot password?** Uses the email already typed. If it is empty or invalid, the page outlines the
   field in red and says so in a pop-up. On success: "Set-password link sent from
   omnyra.training@gmail.com."
5. **"No invite email? Set up with your exam code"** opens the existing form (email, exam code, new
   password, confirm). The email is copied over from the sign-in form. The code is pre-filled when the
   URL carries one. It has a "← Back to sign in" link. On submit: the confirmation email is sent, and a
   pop-up says to click it and then sign in.
   - "Already registered" → the page switches back to Sign in, the email stays filled in, and a pop-up
     offers the set-password link.
6. **Invite link arrival** (`?invited=1`). The existing "You're invited" card stays, but its messages
   become pop-ups. An expired or used link gets an email box plus an **Email me a set-password link**
   button instead of "ask your admin".
7. **Recovery link** (`?recovery=1`): unchanged (the set-password card).
8. **Look:**
   - Password boxes get the same styling as the other fields (add `input[type="password"]` to the
     shared field rule in `portal.css`, which also fixes the admin pages).
   - No "••••••••" placeholder.
   - A show/hide eye button.
   - The heading and the text under it describe the new flow in one line.
9. **Messages:** every error, success and info message is shown with `P.notify`, and the field at fault
   gets the red outline (`field-invalid`). The inline `*Error` / `*Sent` paragraphs are removed.

## Testing
- Python static checks in `tests/` (same style as the admin pop-up tests):
  - the page opens on Sign in
  - the fallback link exists
  - `check_invite` is used after a failed login
  - there are no inline message elements
  - password inputs are styled
- Browser check with a stubbed `OmnyraRemote` for each rule above.
- **Must be checked live with a test student** (it cannot be confirmed from the code): whether Supabase
  sends a working set-password link to an invited student who never clicked their invite.

## Left to the builder
Exact wording, spacing and icon of the eye button, all within the rules above.
