import test from "node:test";
import assert from "node:assert/strict";
import { parseRoute, safeReturnRoute } from "../lib/router.js";
import { speechLocale } from "../lib/pronunciation.js";

test("full app routes detail and deterministic fallback", () => {
  assert.deepEqual(parseRoute("#/library/abc"), { name: "detail", id: "abc" });
  assert.deepEqual(parseRoute("#/progress"), { name: "progress" });
  assert.equal(safeReturnRoute("#/home"), "#/home");
  assert.equal(safeReturnRoute("https://evil.invalid"), "#/library");
  assert.equal(safeReturnRoute("#/unknown"), "#/library");
  assert.equal(safeReturnRoute("#/library/other"), "#/library");
});

test("pronunciation locale defaults English to en-US", () => {
  assert.equal(speechLocale("en"), "en-US");
  assert.equal(speechLocale("en", "en-GB"), "en-GB");
  assert.equal(speechLocale("vi"), "vi-VN");
});
