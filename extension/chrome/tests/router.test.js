import test from "node:test";
import assert from "node:assert/strict";
import { detailRoute, parseRoute, safeReturnRoute } from "../lib/router.js";
import { speechLocale } from "../lib/pronunciation.js";

test("full app routes detail and deterministic fallback", () => {
  assert.deepEqual(parseRoute("#/library/abc"), { name: "detail", id: "abc", tab: "word" });
  assert.deepEqual(parseRoute("#/library/abc?tab=learning"), { name: "detail", id: "abc", tab: "learning" });
  assert.deepEqual(parseRoute("#/library/abc?tab=unknown"), { name: "detail", id: "abc", tab: "word" });
  assert.deepEqual(parseRoute("#/library/topics"), { name: "reading" });
  assert.deepEqual(parseRoute("#/library/topics/work"), { name: "reading" });
  assert.equal(detailRoute("a b", "practice"), "#/library/a%20b?tab=practice");
  assert.deepEqual(parseRoute("#/progress"), { name: "progress" });
  assert.deepEqual(parseRoute("#/reading"), { name: "reading" });
  assert.deepEqual(parseRoute("#/grammar"), { name: "grammar" });
  assert.deepEqual(parseRoute("#/grammar?tab=produce"), { name: "grammar", tab: "produce" });
  assert.deepEqual(parseRoute("#/grammar?tab=unknown"), { name: "grammar" });
  assert.deepEqual(parseRoute("#/ipa"), { name: "ipa" });
  assert.deepEqual(parseRoute("#/ipa?tab=speaking"), { name: "ipa", tab: "speaking" });
  assert.deepEqual(parseRoute("#/ipa?tab=unknown"), { name: "ipa" });
  assert.deepEqual(parseRoute("#/mistakes"), { name: "mistakes" });
  assert.equal(safeReturnRoute("#/home"), "#/home");
  assert.equal(safeReturnRoute("#/reading"), "#/reading");
  assert.equal(safeReturnRoute("#/grammar"), "#/grammar");
  assert.equal(safeReturnRoute("#/grammar?tab=produce"), "#/grammar?tab=produce");
  assert.equal(safeReturnRoute("#/ipa"), "#/ipa");
  assert.equal(safeReturnRoute("#/ipa?tab=speaking"), "#/ipa?tab=speaking");
  assert.equal(safeReturnRoute("#/mistakes"), "#/mistakes");
  assert.equal(safeReturnRoute("https://evil.invalid"), "#/library");
  assert.equal(safeReturnRoute("#/unknown"), "#/library");
  assert.equal(safeReturnRoute("#/library/other"), "#/library");
});

test("pronunciation locale defaults English to en-US", () => {
  assert.equal(speechLocale("en"), "en-US");
  assert.equal(speechLocale("en", "en-GB"), "en-GB");
  assert.equal(speechLocale("vi"), "vi-VN");
});
