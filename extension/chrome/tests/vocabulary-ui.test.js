import test from "node:test";
import assert from "node:assert/strict";
import { filterVocabulary, formatSavedTime, senseSynonyms, vocabularyStatus } from "../lib/vocabulary-ui.js";
import { initializeI18n } from "../lib/i18n.js";

const now = Date.parse("2026-08-09T12:00:00Z");
const items = [
  { display_text: "resilient", custom_meaning: "recover quickly", schedule_version: 1, due_at: "2026-08-09T11:00:00Z", last_saved_at: "2026-08-09T10:00:00Z" },
  { display_text: "ephemeral", custom_meaning: "short lived", schedule_version: 2, due_at: "2026-08-12T12:00:00Z", last_saved_at: "2026-07-20T10:00:00Z" }
];

test("saved vocabulary filters by query and review status", () => {
  assert.equal(filterVocabulary(items, "recover", "all", now).length, 1);
  assert.deepEqual(filterVocabulary(items, "", "due", now).map((item) => item.display_text), ["resilient"]);
  assert.deepEqual(filterVocabulary(items, "", "recent", now).map((item) => item.display_text), ["resilient"]);
});

test("saved vocabulary status uses server due time and schedule version", () => {
  assert.deepEqual(vocabularyStatus({ ...items[0], learning_state: "REVIEW", introduced_at: "2026-08-01T12:00:00Z" }, now), { label: "Due", className: "due" });
  assert.deepEqual(vocabularyStatus({ ...items[1], learning_state: "REVIEW", introduced_at: "2026-08-01T12:00:00Z" }, now), { label: "Learning", className: "learning" });
  assert.deepEqual(vocabularyStatus({ schedule_version: 1, learning_state: "NEW", introduced_at: null, due_at: "2026-08-09T11:00:00Z" }, now), { label: "New", className: "new" });
});

test("sense synonyms are normalized, deduplicated, and bounded", () => {
  assert.deepEqual(senseSynonyms({ synonyms: [" assault ", "raid", "Assault", "  offensive  action ", ""] }), ["assault", "raid", "offensive action"]);
  assert.deepEqual(senseSynonyms({ synonyms: Array.from({ length: 12 }, (_, index) => `s${index}`) }).length, 8);
  assert.deepEqual(senseSynonyms({}), []);
});

test("saved time copy is compact", () => {
  assert.equal(formatSavedTime("2026-08-09T11:30:00Z", now), "Saved 30m ago");
});

test("saved vocabulary presentation follows UI locale without changing filter semantics", async () => {
  await initializeI18n({ preference: "vi", browserLocales: [], root: null });
  assert.equal(formatSavedTime("2026-08-09T11:30:00Z", now), "Đã lưu 30ph trước");
  assert.deepEqual(vocabularyStatus({ ...items[0], learning_state: "REVIEW", introduced_at: "2026-08-01T12:00:00Z" }, now), { label: "Đến hạn", className: "due" });
  assert.equal(filterVocabulary(items, "recover", "all", now).length, 1);
  await initializeI18n({ preference: "en", browserLocales: [], root: null });
});
