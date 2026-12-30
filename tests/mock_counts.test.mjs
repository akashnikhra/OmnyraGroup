// Unit tests for assets/mock-counts.js (run: node --test tests/mock_counts.test.mjs)
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const MC = require("../assets/mock-counts.js");

const rows = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => ({ id: "aigp-mock-0" + n, status: "published" }));

test("counts published exams by id prefix", () => {
  assert.equal(MC.countFor(rows, "aigp-"), 9);
  assert.equal(MC.countFor(rows, "cipm-"), 0);
});

test("ignores rows that are not published, if status is present", () => {
  const more = rows.concat([{ id: "aigp-mock-10", status: "draft" }, { id: "aigp-mock-11", status: "archived" }]);
  assert.equal(MC.countFor(more, "aigp-"), 9);
});

test("prefix must match the start of the id", () => {
  assert.equal(MC.countFor([{ id: "x-aigp-1" }, { id: "aigp-1" }], "aigp-"), 1);
});

test("label uses the one / many templates", () => {
  assert.equal(MC.label(1, "1 mock", "{n} mocks"), "1 mock");
  assert.equal(MC.label(12, "1 mock", "{n} mocks"), "12 mocks");
});

test("label keeps the build value when there is nothing to show", () => {
  assert.equal(MC.label(0, "1 mock", "{n} mocks"), null);
  assert.equal(MC.label(NaN, "1 mock", "{n} mocks"), null);
});

// A tiny fake window: fetch answers with `rows` (or fails), elements are plain objects.
function fakeWin(rows, opts = {}) {
  const calls = [];
  const win = {
    OMNYRA_CONFIG: { SUPABASE_URL: "https://x.supabase.co/", SUPABASE_ANON_KEY: "anon" },
    fetch: (url, init) => {
      calls.push(url);
      if (opts.fail) return Promise.reject(new Error("offline"));
      return Promise.resolve({ ok: true, json: () => Promise.resolve(rows) });
    },
  };
  return { win, calls };
}
function el(prefix, one, many, text) {
  const attrs = { "data-mock-prefix": prefix, "data-one": one, "data-many": many };
  return { textContent: text, getAttribute: (k) => attrs[k] };
}
const scope = (els) => ({ querySelectorAll: () => els });
const ten = [...rows, { id: "aigp-mock-10", status: "published" }];

test("apply fills every count in the given scope from one portal read", async () => {
  const { win, calls } = fakeWin(ten);
  const a = el("aigp-", "1 mock", "{n} mocks", "9 mocks");
  await MC.apply(win, scope([a]));
  assert.equal(a.textContent, "10 mocks");
  assert.equal(calls.length, 1);
  assert.match(calls[0], /^https:\/\/x\.supabase\.co\/rest\/v1\/exams\?select=id,status&status=eq\.published$/);
});

test("apply reads the portal once per page, however many scopes it fills", async () => {
  const { win, calls } = fakeWin(ten);
  const a = el("aigp-", "1 mock", "{n} mocks", "9 mocks");
  const b = el("aigp-", "1 exam", "{n} exams", "9 exams");
  await MC.apply(win, scope([a]));
  await MC.apply(win, scope([b]));
  assert.equal(b.textContent, "10 exams");
  assert.equal(calls.length, 1);
});

test("apply keeps the built text when the portal cannot be reached", async () => {
  const { win } = fakeWin(null, { fail: true });
  const a = el("aigp-", "1 mock", "{n} mocks", "9 mocks");
  await MC.apply(win, scope([a]));
  assert.equal(a.textContent, "9 mocks");
});

test("apply counts each family by its own prefix", async () => {
  const { win } = fakeWin(ten.concat([{ id: "cipm-mock-01", status: "published" }]));
  const a = el("aigp-", "1 mock", "{n} mocks", "?"), c = el("cipm-", "1 mock", "{n} mocks", "?");
  await MC.apply(win, scope([a, c]));
  assert.equal(a.textContent, "10 mocks");
  assert.equal(c.textContent, "1 mock");
});
