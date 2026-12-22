// Unit tests for assets/access.js (run: node --test "Exam Portal/tools/access.test.mjs")
// Admins work in India: run date math under IST so month boundaries are checked there.
process.env.TZ = "Asia/Kolkata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const A = require("../assets/access.js");

const d = (s) => new Date(s);
const iso = (s) => new Date(s).toISOString();

test("addMonths clamps to month end", () => {
  assert.equal(A.addMonths(d("2026-08-31T10:00:00Z"), 6).toISOString(), iso("2027-02-28T10:00:00Z"));
  assert.equal(A.addMonths(d("2027-08-31T10:00:00Z"), 6).toISOString(), iso("2028-02-29T10:00:00Z"));
  assert.equal(A.addMonths(d("2026-01-15T10:00:00Z"), 2).toISOString(), iso("2026-03-15T10:00:00Z"));
});

test("addMonths counts calendar months in the admin's local time (IST)", () => {
  // 1 Mar 2027 03:00 IST is still 28 Feb in UTC; +2 months must land on 1 May IST, not 29 Apr.
  const start = d("2027-02-28T21:30:00Z");
  assert.equal(A.addMonths(start, 2).toISOString(), iso("2027-04-30T21:30:00Z"));
});

test("parseMonths", () => {
  assert.equal(A.parseMonths("6"), 6);
  assert.equal(A.parseMonths(2), 2);
  assert.equal(A.parseMonths(" none "), null);
  assert.equal(A.parseMonths(""), undefined);
  assert.equal(A.parseMonths(undefined), undefined);
  assert.throws(() => A.parseMonths("3"), /BAD_MONTHS/);
});

test("existingEnd", () => {
  const rows = [
    { email: "a@x.com", status: "registered", access_expires_at: "2027-06-08T00:00:00.000Z" },
    { email: "a@x.com", status: "revoked", access_expires_at: "2030-01-01T00:00:00.000Z" },
    { email: "b@x.com", status: "invited", access_expires_at: "2029-01-01T00:00:00.000Z" },
  ];
  assert.equal(A.existingEnd(rows, "A@x.com "), "2027-06-08T00:00:00.000Z");
  assert.equal(A.existingEnd(rows, "c@x.com"), undefined);
  assert.equal(A.existingEnd([...rows, { email: "a@x.com", status: "invited", access_expires_at: null }], "a@x.com"), null);
  // an end date already in the past is not reused (admin must pick a new duration)
  assert.equal(A.existingEnd(rows, "a@x.com", d("2027-07-01T00:00:00Z")), undefined);
});

test("resolveExpiry", () => {
  const now = d("2026-12-08T09:00:00Z");
  assert.equal(A.resolveExpiry(6, undefined, now), iso("2027-06-08T09:00:00Z"));
  assert.equal(A.resolveExpiry(null, "2027-01-01T00:00:00.000Z", now), null);
  assert.equal(A.resolveExpiry(undefined, "2027-01-01T00:00:00.000Z", now), "2027-01-01T00:00:00.000Z");
  assert.equal(A.resolveExpiry(undefined, null, now), null);
  assert.throws(() => A.resolveExpiry(undefined, undefined, now), /MONTHS_REQUIRED/);
});

test("extendEnd starts from the later of now and current end", () => {
  const now = d("2026-12-08T09:00:00Z");
  assert.equal(A.extendEnd("2026-10-01T00:00:00.000Z", 2, now), iso("2027-02-08T09:00:00Z"));
  assert.equal(A.extendEnd("2027-01-10T00:00:00.000Z", 6, now), iso("2027-07-10T00:00:00Z"));
  assert.equal(A.extendEnd(null, 2, now), iso("2027-02-08T09:00:00Z"));
});

test("accessLabel", () => {
  const now = d("2026-12-08T09:00:00Z");
  assert.deepEqual(A.accessLabel(null, now), { text: "No limit", expired: false });
  assert.equal(A.accessLabel("2026-12-01T00:00:00.000Z", now).expired, true);
  assert.equal(A.accessLabel("2027-06-08T00:00:00.000Z", now).expired, false);
  assert.match(A.accessLabel("2027-06-08T00:00:00.000Z", now).text, /2027/);
});

/* ---------- multi-exam grants + top-ups (2026-12-22 grant-access flow) ---------- */
const NOW = d("2027-01-10T06:00:00Z");
const EXAMS = [
  { id: "grc-fundamentals", title: "GRC", status: "published" },
  { id: "aigp-practice-1", title: "AIGP Practice Mock 1", status: "published" },
  { id: "aigp-practice-2", title: "AIGP Practice Mock 2", status: "published" },
  { id: "aigp-practice-5", title: "AIGP Practice Mock 5", status: "published" },
  { id: "aigp-practice-6", title: "AIGP Practice Mock 6", status: "draft" },
];
const CODES = [
  { code: "GRC-AUG-01", exam_id: "grc-fundamentals", active: true, expires_at: null, created_at: "2026-08-01T00:00:00Z" },
  { code: "AIGP-1-OLD", exam_id: "aigp-practice-1", active: true, expires_at: null, created_at: "2026-09-01T00:00:00Z" },
  { code: "AIGP-1-NEW", exam_id: "aigp-practice-1", active: true, expires_at: null, created_at: "2026-10-01T00:00:00Z" },
  { code: "AIGP-2", exam_id: "aigp-practice-2", active: false, expires_at: null, created_at: "2026-10-01T00:00:00Z" },
  { code: "AIGP-5", exam_id: "aigp-practice-5", active: true, expires_at: null, created_at: "2026-12-01T00:00:00Z" },
];
const inv = (id, email, code, exam_id, end, status = "registered", created_at = "2026-11-01T00:00:00Z") =>
  ({ id, email, exam_code: code, exam_id, status, access_expires_at: end, created_at, emailed_at: null });

test("examFamily strips a trailing number", () => {
  assert.equal(A.examFamily("aigp-practice-12"), "aigp-practice");
  assert.equal(A.examFamily("grc-fundamentals"), "grc-fundamentals");
});

test("autoCodeName: uppercase, unique, valid, max 32", () => {
  assert.equal(A.autoCodeName("aigp-practice-5", []), "AIGP-PRACTICE-5");
  assert.equal(A.autoCodeName("aigp-practice-5", ["AIGP-PRACTICE-5"]), "AIGP-PRACTICE-5-2");
  assert.equal(A.autoCodeName("aigp-practice-5", ["AIGP-PRACTICE-5", "AIGP-PRACTICE-5-2"]), "AIGP-PRACTICE-5-3");
  const long = "x".repeat(40);
  const c = A.autoCodeName(long, [long.toUpperCase().slice(0, 32)]);
  assert.ok(c.length <= 32);
  assert.match(c, /^[A-Z0-9][A-Z0-9-]{3,31}$/);
  assert.match(A.autoCodeName("ai gp_x.1", []), /^[A-Z0-9][A-Z0-9-]{3,31}$/);
});

test("pickCodeForExam: newest active, else blocked, else null", () => {
  assert.deepEqual(A.pickCodeForExam(CODES, "aigp-practice-1", NOW), { code: "AIGP-1-NEW" });
  assert.deepEqual(A.pickCodeForExam(CODES, "aigp-practice-2", NOW), { blocked: true });
  assert.equal(A.pickCodeForExam(CODES, "aigp-practice-9", NOW), null);
  const expired = [{ code: "OLD-1", exam_id: "e1", active: true, expires_at: "2026-01-01T00:00:00Z", created_at: "2025-01-01T00:00:00Z" }];
  assert.deepEqual(A.pickCodeForExam(expired, "e1", NOW), { blocked: true });
});

test("parseEmails: split, lowercase, dedupe, report invalid", () => {
  assert.deepEqual(A.parseEmails(" A@x.com;a@x.com\nb@y.com, bad "), { emails: ["a@x.com", "b@y.com"], invalid: ["bad"] });
  assert.deepEqual(A.parseEmails(""), { emails: [], invalid: [] });
});

test("parseExamCell: codes, exam ids and AIGP-ALL", () => {
  const ctx = { codes: CODES, exams: EXAMS };
  const r = A.parseExamCell("aigp-all; GRC-AUG-01", ctx);
  assert.deepEqual(r.examIds.sort(), ["aigp-practice-1", "aigp-practice-2", "aigp-practice-5", "grc-fundamentals"]);
  assert.deepEqual(r.unknown, []);
  assert.deepEqual(A.parseExamCell("aigp-1-new|aigp-practice-1", ctx).examIds, ["aigp-practice-1"]);
  assert.deepEqual(A.parseExamCell("NOPE", ctx), { examIds: [], unknown: ["NOPE"], unpublished: [] });
});

test("planGrant keep: reuses a live end, refuses an ended one", () => {
  const known = [
    inv("1", "a@x.com", "AIGP-1-NEW", "aigp-practice-1", "2027-02-17T00:00:00.000Z"),
    inv("2", "old@x.com", "AIGP-1-NEW", "aigp-practice-1", "2027-01-01T00:00:00.000Z"),
  ];
  const p = A.planGrant({ emails: ["a@x.com", "old@x.com", "new@x.com"], examIds: ["aigp-practice-5"], mode: "keep", known, now: NOW });
  assert.deepEqual(p.rows, [{ email: "a@x.com", exam_id: "aigp-practice-5", access_expires_at: "2027-02-17T00:00:00.000Z" }]);
  assert.deepEqual(p.errors.map(e => [e.email, e.msg]), [
    ["old@x.com", "needs a duration (no current access)"],
    ["new@x.com", "needs a duration (no current access)"],
  ]);
});

test("planGrant explicit months: one end per email, warns on a different current end", () => {
  const known = [inv("1", "a@x.com", "AIGP-1-NEW", "aigp-practice-1", "2027-02-17T00:00:00.000Z")];
  const p = A.planGrant({ emails: ["a@x.com", "n@x.com"], examIds: ["aigp-practice-1", "aigp-practice-5"], mode: 6, known, now: NOW });
  const end = A.addMonths(NOW, 6).toISOString();
  // a@ already holds aigp-practice-1 live: only the new exam is written (spec: new grants only).
  assert.deepEqual(p.rows.map(r => r.email + "|" + r.exam_id), [
    "a@x.com|aigp-practice-5", "n@x.com|aigp-practice-1", "n@x.com|aigp-practice-5"]);
  assert.ok(p.rows.every(r => r.access_expires_at === end));
  assert.equal(p.errors.length, 0);
  assert.equal(p.warnings.length, 1);
  assert.equal(p.warnings[0].email, "a@x.com");
  assert.match(p.warnings[0].msg, /current exams end/);
  const none = A.planGrant({ emails: ["n@x.com"], examIds: ["aigp-practice-1"], mode: null, known, now: NOW });
  assert.equal(none.rows[0].access_expires_at, null);
});

test("topUpCandidates: live AIGP students missing a published mock keep their end", () => {
  const invites = [
    inv("1", "s1@x.com", "AIGP-1-NEW", "aigp-practice-1", "2027-02-17T00:00:00.000Z"),
    inv("2", "s2@x.com", "AIGP-1-NEW", "aigp-practice-1", null),
    inv("3", "s3@x.com", "AIGP-1-NEW", "aigp-practice-1", "2027-01-01T00:00:00.000Z"),
    inv("4", "s4@x.com", "AIGP-1-NEW", "aigp-practice-1", null),
    inv("5", "s4@x.com", "AIGP-5", "aigp-practice-5", null, "revoked"),
    inv("6", "g@x.com", "GRC-AUG-01", "grc-fundamentals", null),
  ];
  const c = A.topUpCandidates({ invites, codes: CODES, exams: EXAMS, now: NOW });
  const five = c.find(x => x.exam_id === "aigp-practice-5");
  assert.ok(five);
  assert.equal(five.blocked, false);
  assert.equal(five.title, "AIGP Practice Mock 5");
  assert.deepEqual(five.students, [
    { email: "s1@x.com", access_expires_at: "2027-02-17T00:00:00.000Z" },
    { email: "s2@x.com", access_expires_at: null },
  ]);
  assert.ok(!c.some(x => x.exam_id === "aigp-practice-6"));        // draft
  const two = c.find(x => x.exam_id === "aigp-practice-2");          // paused code only
  assert.equal(two.blocked, true);
});

test("groupByStudent: one row per email with a rolled-up status", () => {
  const byCode = A.codesByCode(CODES);
  const rows = A.groupByStudent([
    inv("1", "b@x.com", "AIGP-1-NEW", "aigp-practice-1", "2027-03-01T00:00:00.000Z", "registered"),
    inv("2", "B@x.com", "AIGP-5", "aigp-practice-5", null, "revoked"),
    inv("3", "a@x.com", "AIGP-1-NEW", "aigp-practice-1", "2027-01-01T00:00:00.000Z", "invited"),
    inv("4", "c@x.com", "AIGP-5", "aigp-practice-5", null, "revoked"),
  ], byCode, NOW);
  assert.deepEqual(rows.map(r => [r.email, r.status]), [["a@x.com", "expired"], ["b@x.com", "registered"], ["c@x.com", "revoked"]]);
  assert.equal(rows[1].invites.length, 2);
  assert.equal(rows[1].accessUntil, "2027-03-01T00:00:00.000Z");
});

test("oneInvitePerEmail: earliest live invite only", () => {
  const byCode = A.codesByCode(CODES);
  const ids = A.oneInvitePerEmail([
    inv("r", "a@x.com", "AIGP-1-NEW", "aigp-practice-1", null, "revoked", "2026-01-01T00:00:00Z"),
    inv("late", "a@x.com", "AIGP-5", "aigp-practice-5", null, "invited", "2026-12-01T00:00:00Z"),
    inv("early", "a@x.com", "AIGP-1-NEW", "aigp-practice-1", null, "invited", "2026-11-01T00:00:00Z"),
    inv("mid", "A@x.com", "GRC-AUG-01", "grc-fundamentals", null, "invited", "2026-11-15T00:00:00Z"),
    inv("paused", "p@x.com", "AIGP-2", "aigp-practice-2", null, "invited"),
  ], byCode, NOW);
  assert.deepEqual(ids, ["early"]);
});

test("dropUnchanged: skips grants the student already has with the same end", () => {
  const have = [
    inv("1", "a@x.com", "AIGP-1-NEW", "aigp-practice-1", "2027-02-17T00:00:00.000Z"),
    inv("2", "a@x.com", "AIGP-5", "aigp-practice-5", null, "revoked"),
    inv("3", "b@x.com", "AIGP-1-NEW", "aigp-practice-1", null),
  ];
  const rows = [
    { email: "A@x.com", exam_id: "aigp-practice-1", access_expires_at: "2027-02-17T00:00:00.000Z" }, // same → drop
    { email: "a@x.com", exam_id: "aigp-practice-5", access_expires_at: null },                       // revoked → keep (reinstates)
    { email: "b@x.com", exam_id: "aigp-practice-1", access_expires_at: null },                       // same no-limit → drop
    { email: "b@x.com", exam_id: "aigp-practice-1", access_expires_at: "2027-09-01T00:00:00.000Z" }, // new end → keep
  ];
  assert.deepEqual(A.dropUnchanged(rows, have).map(r => r.exam_id + "|" + r.email + "|" + r.access_expires_at), [
    "aigp-practice-5|a@x.com|null", "aigp-practice-1|b@x.com|2027-09-01T00:00:00.000Z"]);
});

test("planGrant explicit months never shortens a held exam; an ended exam is renewed", () => {
  const known = [
    inv("1", "u@x.com", "AIGP-1-NEW", "aigp-practice-1", null),                        // no limit, live
    inv("2", "e@x.com", "AIGP-1-NEW", "aigp-practice-1", "2026-12-01T00:00:00.000Z"),  // ended
    inv("3", "r@x.com", "AIGP-1-NEW", "aigp-practice-1", null, "revoked"),             // revoked
  ];
  const p = A.planGrant({ emails: ["u@x.com", "e@x.com", "r@x.com"], examIds: ["aigp-practice-1", "aigp-practice-2"], mode: 2, known, now: NOW });
  assert.deepEqual(p.rows.map(r => r.email + "|" + r.exam_id), [
    "u@x.com|aigp-practice-2", "e@x.com|aigp-practice-1", "e@x.com|aigp-practice-2",
    "r@x.com|aigp-practice-2"]); // revoked aigp-practice-1 is skipped (M2: a grant never undoes a revoke)
  const u = p.warnings.find(w => w.email === "u@x.com");
  assert.match(u.msg, /1 exam already held is left as is/);
});

test("rowCode: reuses the student's existing invite code for that exam", () => {
  const have = [
    inv("1", "a@x.com", "AIGP-M1", "aigp-practice-1", null),
    inv("2", "a@x.com", "AIGP-OLD", "aigp-practice-2", null, "revoked"),
  ];
  const map = { "aigp-practice-1": "AIGP-NEW1", "aigp-practice-2": "AIGP-NEW2", "aigp-practice-5": "AIGP-5" };
  assert.equal(A.rowCode({ email: "A@x.com", exam_id: "aigp-practice-1" }, have, map), "AIGP-M1");
  assert.equal(A.rowCode({ email: "a@x.com", exam_id: "aigp-practice-2" }, have, map), "AIGP-OLD");
  assert.equal(A.rowCode({ email: "a@x.com", exam_id: "aigp-practice-5" }, have, map), "AIGP-5");
  assert.equal(A.rowCode({ email: "b@x.com", exam_id: "aigp-practice-1" }, have, map), "AIGP-NEW1");
});

/* ---------- deferred review minors (M1–M4) ---------- */
test("M1 parseEmails: unwraps Name <email>, rejects trailing dots and brackets", () => {
  const p = A.parseEmails('"Jo Smith" <JO@x.com>, <b@y.com>; c@d.com., ok@e.io\nPat Lee <pat@z.org>');
  assert.deepEqual(p.emails, ["jo@x.com", "b@y.com", "ok@e.io", "pat@z.org"]);
  assert.deepEqual(p.invalid, ["c@d.com."]);
  assert.equal(A.isEmail("a@b.co"), true);
  assert.equal(A.isEmail("a@b.co."), false);
  assert.equal(A.isEmail("<a@b.co>"), false);
});

test("M2 planGrant: a revoked exam is never re-granted, in any mode", () => {
  const known = [
    inv("1", "a@x.com", "AIGP-1-NEW", "aigp-practice-1", "2027-03-01T00:00:00.000Z"),
    inv("2", "a@x.com", "AIGP-5", "aigp-practice-5", "2027-03-01T00:00:00.000Z", "revoked"),
  ];
  for (const mode of [6, null, "keep"]) {
    const p = A.planGrant({ emails: ["a@x.com"], examIds: ["aigp-practice-1", "aigp-practice-2", "aigp-practice-5"], mode, known, codes: CODES, now: NOW });
    assert.ok(!p.rows.some(r => r.exam_id === "aigp-practice-5"), "mode " + mode);
    assert.match(p.warnings.find(w => w.email === "a@x.com").msg, /1 revoked exam skipped/);
  }
  const s = A.skipRevoked([{ email: "A@x.com", exam_id: "aigp-practice-5" }, { email: "a@x.com", exam_id: "aigp-practice-2" }], known);
  assert.deepEqual(s.rows.map(r => r.exam_id), ["aigp-practice-2"]);
  assert.equal(s.skipped, 1);
});

test("M3 planGrant keep: access only through a paused code is not current access", () => {
  const known = [inv("1", "p@x.com", "AIGP-2", "aigp-practice-2", "2027-06-01T00:00:00.000Z")]; // AIGP-2 is paused
  const p = A.planGrant({ emails: ["p@x.com"], examIds: ["aigp-practice-5"], mode: "keep", known, codes: CODES, now: NOW });
  assert.equal(p.rows.length, 0);
  assert.match(p.errors[0].msg, /needs a duration/);
  assert.equal(A.existingEnd(A.liveCodeInvites(known, CODES, NOW), "p@x.com", NOW), undefined);
});

test("M4 parseExamCell: draft exams are reported, not granted", () => {
  const codes = CODES.concat([{ code: "AIGP-6", exam_id: "aigp-practice-6", active: true, expires_at: null, created_at: "2026-12-10T00:00:00Z" }]);
  const r = A.parseExamCell("AIGP-6; aigp-practice-6; AIGP-5", { codes, exams: EXAMS });
  assert.deepEqual(r.examIds, ["aigp-practice-5"]);
  assert.deepEqual(r.unpublished, ["AIGP-6", "aigp-practice-6"]);
});

test("inviteLinkState: only an invited student whose link is over 24h old (or never sent) counts as expired", () => {
  const now = d("2026-12-22T12:00:00Z");
  const st = (status, emailedAt) => ({ email: "k@x.com", status, emailedAt });
  assert.equal(A.inviteLinkState(st("invited", "2026-12-21T11:59:59Z"), now), "expired");
  assert.equal(A.inviteLinkState(st("invited", "2026-12-21T12:00:00Z"), now), "expired");
  assert.equal(A.inviteLinkState(st("invited", "2026-12-21T12:00:01Z"), now), "fresh");
  assert.equal(A.inviteLinkState(st("invited", null), now), "expired");
  assert.equal(A.inviteLinkState(st("registered", "2026-10-01T00:00:00Z"), now), "signed-in");
  assert.equal(A.inviteLinkState(st("revoked", "2026-10-01T00:00:00Z"), now), "none");
  assert.equal(A.inviteLinkState(st("expired", "2026-10-01T00:00:00Z"), now), "none");
  assert.equal(A.inviteLinkState(undefined, now), "none");
});
