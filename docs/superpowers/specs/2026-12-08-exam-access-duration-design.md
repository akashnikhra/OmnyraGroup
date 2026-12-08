# Exam Portal — per-student access duration (design)

Date: 2026-12-08 · Status: draft for approval · Size: small change

## Why
AIGP mock access is now sold as two plans: **6 months for ₹1,000** and **2 months for ₹500**
(website, PR #9/#10). Today an invite never expires, so the portal cannot honour a plan length.
The website promises access is "counted from the day your exam portal invite is sent".

## How the team works today (from the conversation)
1. Team adds **one** invite (email + one code) and shares the link.
2. Student registers.
3. Team adds the **remaining 7 AIGP codes one by one**; each shows up in the student's list.
One code = one exam, so one AIGP buyer = 8 invite rows added at different times.

## Goals
- Admin picks **2 months / 6 months** when inviting; the student loses access when it ends.
- All of one purchase's invites share **one end date**, counted from the first invite.
- Enforced on the server (Supabase), not only in the UI.
- Admin can see the end date and **extend** it.

## Non-goals / anti-goals
- No payment integration, no automatic emails about expiry.
- No change to the one-code-one-exam model, no new "product/certification" table (approach B).
- Must not lock out existing students: existing invites keep **no limit**.

## Approaches considered
- **A. Duration on every invite** — smallest; team picks it 8×, dates drift. Rejected.
- **B. One access record per student per certification** — cleanest; new table, code tagging,
  every check rewritten. Rejected as too heavy for now.
- **C. Duration on the invite; later invites for the same email reuse the existing end date** —
  **chosen by the user.**

## Design (C)
**Data.** New nullable column `exam_invites.access_expires_at timestamptz` (NULL = no limit).
Delivered as `supabase/migration_exam_access_v4.sql`, safe to re-run. The user runs it in the
Supabase SQL editor **before** the updated portal pages are deployed (the new pages write the column).

**Server enforcement.** An invite counts as live only if `status <> 'revoked'`, code active and
unexpired (as today) **and** `access_expires_at is null or access_expires_at > now()`. Applied in
`check_invite`, `validate_invite` (new error `ACCESS_EXPIRED`), `start_attempt`, and the
"own codes read" policy. *My call:* an attempt already in progress when access ends can still be
resumed and submitted; only starting a new attempt is blocked.

**Single invite form.** New field "Access duration": `2 months`, `6 months`, `No limit`.
When the typed email already has a live invite with an end date, a fourth option
"Same as existing — ends 8 Jun 2027" appears and is pre-selected. Otherwise the admin must pick
(no silent default). End date = now + N calendar months (*my call:* counted from when the invite is
added, which is the same day it is sent in practice).

**Bulk upload.** Optional third column `access_months` (`2`, `6`, `none`). Blank → reuse that
email's existing end date; blank with no existing invite → row error "access_months required".
Template updated to `email,exam_code,access_months`. The old two-column header still works
(every row then needs an existing invite, or errors).

**Invites list.** New "Access until" column: date, `no limit`, or an `expired` badge.
**Extend** button per row: +2 or +6 months, from the later of today or the current end date;
applies to every invite of that email with the same end date (i.e. the whole purchase).

**Student side.** Login shows "Your access ended on <date>. Contact OMNyra to renew." for
`ACCESS_EXPIRED`; expired exams drop out of the student's list (`myExamIds`). *My call:* the student
dashboard shows "Access until <date>" when one is set.

## Left to the builder
Exact markup/styling (reuse existing `field`, `badge`, `btn-outline` classes); month arithmetic
helper (end-of-month clamp, e.g. 31 Aug + 6 months = 28/29 Feb); tests for the date helper and
bulk-row validation.
