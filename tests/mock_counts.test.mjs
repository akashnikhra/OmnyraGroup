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
