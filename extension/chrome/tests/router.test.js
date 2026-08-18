import test from "node:test";
import assert from "node:assert/strict";
import { detailRoute, grammarRoute, libraryRoute, parseRoute, safeReturnRoute } from "../lib/router.js";
import { speechLocale } from "../lib/pronunciation.js";

test("full app routes detail and deterministic fallback", () => {
  assert.deepEqual(parseRoute("#/library/abc"), { name: "detail", id: "abc", tab: "word" });
  assert.deepEqual(parseRoute("#/library/abc?tab=learning"), { name: "detail", id: "abc", tab: "learning" });
  assert.deepEqual(parseRoute("#/library/abc?tab=unknown"), { name: "detail", id: "abc", tab: "word" });
  assert.deepEqual(parseRoute("#/library/topics"), { name: "reading" });
  assert.deepEqual(parseRoute("#/library/topics/work"), { name: "reading" });
  assert.deepEqual(parseRoute("#/library?q=resilient&state=difficult&sort=alpha"), { name: "library", query: "resilient", filter: "difficult", sort: "alpha" });
  assert.deepEqual(parseRoute("#/library?state=unknown&sort=unknown"), { name: "library" });
  assert.equal(libraryRoute({ query: "at a crossroads", filter: "due", sort: "due" }), "#/library?q=at+a+crossroads&state=due&sort=due");
  assert.equal(detailRoute("a b", "practice"), "#/library/a%20b?tab=practice");
  assert.deepEqual(parseRoute("#/progress"), { name: "progress" });
  assert.deepEqual(parseRoute("#/reading"), { name: "reading" });
  assert.deepEqual(parseRoute("#/grammar"), { name: "grammar" });
  assert.deepEqual(parseRoute("#/grammar/present-perfect"), { name: "grammar", topicId: "present-perfect" });
  assert.deepEqual(parseRoute("#/grammar/present-perfect?tab=practice"), { name: "grammar", topicId: "present-perfect", tab: "practice" });
  assert.deepEqual(parseRoute("#/grammar/group/tenses-time"), { name: "grammar", groupId: "tenses-time" });
  assert.deepEqual(parseRoute("#/grammar?tab=produce"), { name: "grammar", tab: "produce" });
  assert.equal(grammarRoute({ topicId: "present-perfect", tab: "practice" }), "#/grammar/present-perfect?tab=practice");
  assert.equal(grammarRoute({ groupId: "tenses-time" }), "#/grammar/group/tenses-time");
  assert.deepEqual(parseRoute("#/grammar?tab=unknown"), { name: "grammar" });
  assert.deepEqual(parseRoute("#/ipa"), { name: "ipa" });
  assert.deepEqual(parseRoute("#/ipa?tab=speaking"), { name: "ipa", tab: "speaking" });
  assert.deepEqual(parseRoute("#/ipa?tab=unknown"), { name: "ipa" });
  assert.deepEqual(parseRoute("#/mistakes"), { name: "mistakes" });
  assert.equal(safeReturnRoute("#/home"), "#/home");
  assert.equal(safeReturnRoute("#/reading"), "#/reading");
  assert.equal(safeReturnRoute("#/grammar"), "#/grammar");
  assert.equal(safeReturnRoute("#/grammar?tab=produce"), "#/grammar?tab=produce");
  assert.equal(safeReturnRoute("#/grammar/present-perfect?tab=practice"), "#/grammar/present-perfect?tab=practice");
  assert.equal(safeReturnRoute("#/ipa"), "#/ipa");
  assert.equal(safeReturnRoute("#/ipa?tab=speaking"), "#/ipa?tab=speaking");
  assert.equal(safeReturnRoute("#/mistakes"), "#/mistakes");
  assert.equal(safeReturnRoute("#/library?q=resilient&state=difficult&sort=alpha"), "#/library?q=resilient&state=difficult&sort=alpha");
  assert.equal(safeReturnRoute("https://evil.invalid"), "#/library");
  assert.equal(safeReturnRoute("#/unknown"), "#/library");
  assert.equal(safeReturnRoute("#/library/other"), "#/library");
});

test("pronunciation locale defaults English to en-US", () => {
  assert.equal(speechLocale("en"), "en-US");
  assert.equal(speechLocale("en", "en-GB"), "en-GB");
  assert.equal(speechLocale("vi"), "vi-VN");
});
