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
