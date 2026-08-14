import test from "node:test";
import assert from "node:assert/strict";
import { buildSmartCaptureCopy, buildSmartIndex, buildSmartSensePreview, findSmartIndexItem, normalizeSmartTerm } from "../lib/smart-capture.js";
import { createI18n } from "../lib/i18n.js";

test("Smart Capture copy is resolved by the shared runtime catalog", () => {
  const en = buildSmartCaptureCopy(createI18n({ preference: "en", browserLocales: [], root: null }), { sourceLanguage: "en", translationLanguage: "vi" });
  const vi = buildSmartCaptureCopy(createI18n({ preference: "vi", browserLocales: [], root: null }), { sourceLanguage: "en", translationLanguage: "vi" });
  assert.equal(en.readyToSave, "EN → VI · Not saved yet");
  assert.equal(en.savedForPair, "EN → VI · Saved");
  assert.equal(vi.readyToSave, "EN → VI · Chưa lưu");
  assert.equal(vi.savedForPair, "EN → VI · Đã lưu");
  assert.equal(vi.lookingUpMeaning, "Đang tra nghĩa…");
  assert.equal(vi.chooseMeaning, "Chọn nghĩa muốn lưu");
  assert.equal(vi.signIn, "Đăng nhập Vade");
  assert.equal(vi.stateDue, "Đến hạn");
});

test("smart preview keeps the recommended sense visible and produces capture-safe preferred sense metadata", () => {
  const preview = buildSmartSensePreview({
    provider: "dictionary",
    meanings: [
      { position: 1, part_of_speech: "noun", meaning_text: "sức mạnh", definition_en: "the quality of being strong" },
      { position: 2, part_of_speech: "noun", meaning_text: "độ bền", definition_en: "the ability to resist force" },
      { position: 3, part_of_speech: "noun", meaning_text: "cường độ", definition_en: "degree of intensity" },
      { position: 4, part_of_speech: "noun", meaning_text: "năng lực", definition_en: "capacity or power" },
      { position: 5, part_of_speech: "noun", meaning_text: "điểm mạnh", definition_en: "a strong point", recommended: true }
    ]
  });
  assert.equal(preview.senses.length, 4);
  assert.equal(preview.selectedPosition, 5);
  assert.equal(preview.senses[0].position, 5);
  assert.deepEqual(preview.senses[0].preferredSense, {
    position: 5,
    part_of_speech: "noun",
    definition_en: "a strong point"
  });
  assert(!preview.senses.some((sense) => sense.position === 4));
});

test("smart capture index matches normalized saved vocabulary without a network lookup", () => {
  const index = buildSmartIndex([
    { id: "uv-1", display_text: "  Resilient ", normalized_text: "resilient", source_language: "en", translation_language: "vi", primary_meaning: "kiên cường", phonetic: "/rɪˈzɪliənt/", learning_state: "REVIEW", enrichment_status: "READY" }
  ]);
  assert.equal(normalizeSmartTerm("  RESILIENT\n"), "resilient");
  assert.deepEqual(findSmartIndexItem(index, "RESILIENT"), {
    normalized: "resilient",
    id: "uv-1",
    displayText: "  Resilient ",
    primaryMeaning: "kiên cường",
    sourceLanguage: "en",
    translationLanguage: "vi",
    phonetic: "/rɪˈzɪliənt/",
    learningState: "REVIEW",
    enrichmentStatus: "READY"
  });
  assert.equal(findSmartIndexItem(index, "RESILIENT", { sourceLanguage: "en", translationLanguage: "vi" })?.id, "uv-1");
  assert.equal(findSmartIndexItem(index, "RESILIENT", { sourceLanguage: "en", translationLanguage: "ja" }), null);
  assert.equal(findSmartIndexItem(index, "different"), null);
});

test("smart capture index prefers personal meaning and treats unintroduced vocabulary as New", () => {
  const [item] = buildSmartIndex([{ id: "uv-2", display_text: "ephemeral", custom_meaning: "ngắn ngủi", primary_meaning: "phù du", introduced_at: null }]);
  assert.equal(item.primaryMeaning, "ngắn ngủi");
  assert.equal(item.learningState, "NEW");
});
