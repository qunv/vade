import { describe, expect, it } from "vitest";
import { buildSmartIndex, buildSmartSensePreview, findSmartIndexItem, normalizeSmartTerm } from "./smart-capture";

// The original suite's first test, "Smart Capture copy is resolved by the shared runtime catalog",
// builds the copy through lib/i18n.js (createI18n + the en/vi catalogs). The i18n runtime is not part
// of this port, so that test is intentionally not ported here.
describe("smart capture", () => {
  it("smart preview keeps the recommended sense visible and produces capture-safe preferred sense metadata", () => {
    const preview = buildSmartSensePreview({
      provider: "dictionary",
      meanings: [
        { position: 1, part_of_speech: "noun", meaning_text: "sức mạnh", definition_en: "the quality of being strong" },
        { position: 2, part_of_speech: "noun", meaning_text: "độ bền", definition_en: "the ability to resist force" },
        { position: 3, part_of_speech: "noun", meaning_text: "cường độ", definition_en: "degree of intensity" },
        { position: 4, part_of_speech: "noun", meaning_text: "năng lực", definition_en: "capacity or power" },
        {
          position: 5,
          part_of_speech: "noun",
          meaning_text: "điểm mạnh",
          definition_en: "a strong point",
          recommended: true,
        },
      ],
    });
    expect(preview.senses.length).toBe(4);
    expect(preview.selectedPosition).toBe(5);
    expect(preview.senses[0]?.position).toBe(5);
    expect(preview.senses[0]?.preferredSense).toStrictEqual({
      position: 5,
      part_of_speech: "noun",
      definition_en: "a strong point",
    });
    expect(preview.senses.some((sense) => sense.position === 4)).toBeFalsy();
  });

  it("smart capture index matches normalized saved vocabulary without a network lookup", () => {
    const index = buildSmartIndex([
      {
        id: "uv-1",
        display_text: "  Resilient ",
        normalized_text: "resilient",
        source_language: "en",
        translation_language: "vi",
        primary_meaning: "kiên cường",
        phonetic: "/rɪˈzɪliənt/",
        learning_state: "REVIEW",
        enrichment_status: "READY",
      },
    ]);
    expect(normalizeSmartTerm("  RESILIENT\n")).toBe("resilient");
    expect(findSmartIndexItem(index, "RESILIENT")).toStrictEqual({
      normalized: "resilient",
      id: "uv-1",
      displayText: "  Resilient ",
      primaryMeaning: "kiên cường",
      sourceLanguage: "en",
      translationLanguage: "vi",
      phonetic: "/rɪˈzɪliənt/",
      learningState: "REVIEW",
      enrichmentStatus: "READY",
    });
    expect(findSmartIndexItem(index, "RESILIENT", { sourceLanguage: "en", translationLanguage: "vi" })?.id).toBe(
      "uv-1",
    );
    expect(findSmartIndexItem(index, "RESILIENT", { sourceLanguage: "en", translationLanguage: "ja" })).toBe(null);
    expect(findSmartIndexItem(index, "different")).toBe(null);
  });

  it("smart capture index prefers personal meaning and treats unintroduced vocabulary as New", () => {
    const [item] = buildSmartIndex([
      {
        id: "uv-2",
        display_text: "ephemeral",
        custom_meaning: "ngắn ngủi",
        primary_meaning: "phù du",
        introduced_at: null,
      },
    ]);
    expect(item?.primaryMeaning).toBe("ngắn ngủi");
    expect(item?.learningState).toBe("NEW");
  });
});
