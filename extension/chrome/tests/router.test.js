import test from "node:test";
import assert from "node:assert/strict";
import { detailRoute, parseRoute, safeReturnRoute, topicRoute } from "../lib/router.js";
import { speechLocale } from "../lib/pronunciation.js";

test("full app routes detail and deterministic fallback", () => {
  assert.deepEqual(parseRoute("#/library/abc"), { name: "detail", id: "abc", tab: "word" });
  assert.deepEqual(parseRoute("#/library/abc?tab=learning"), { name: "detail", id: "abc", tab: "learning" });
  assert.deepEqual(parseRoute("#/library/abc?tab=unknown"), { name: "detail", id: "abc", tab: "word" });
  assert.deepEqual(parseRoute("#/library/topics"), { name: "topics" });
  assert.deepEqual(parseRoute("#/library/topics/work"), { name: "topic-detail", slug: "work" });
  assert.equal(detailRoute("a b", "practice"), "#/library/a%20b?tab=practice");
  assert.equal(topicRoute(), "#/library/topics");
  assert.equal(topicRoute("work & meetings"), "#/library/topics/work%20%26%20meetings");
  assert.deepEqual(parseRoute("#/progress"), { name: "progress" });
  assert.deepEqual(parseRoute("#/reading"), { name: "reading" });
  assert.equal(safeReturnRoute("#/home"), "#/home");
  assert.equal(safeReturnRoute("#/reading"), "#/reading");
  assert.equal(safeReturnRoute("https://evil.invalid"), "#/library");
  assert.equal(safeReturnRoute("#/unknown"), "#/library");
  assert.equal(safeReturnRoute("#/library/other"), "#/library");
});

test("pronunciation locale defaults English to en-US", () => {
  assert.equal(speechLocale("en"), "en-US");
  assert.equal(speechLocale("en", "en-GB"), "en-GB");
  assert.equal(speechLocale("vi"), "vi-VN");
});
