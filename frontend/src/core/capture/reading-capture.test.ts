import { describe, expect, it } from "vitest";
import {
  prepareReadingExpressionCapture,
  readingCaptureProvenance,
  type VocabularyPreviewRequest,
} from "./reading-capture";

describe("reading capture", () => {
  it("Today’s Reading does not persist source headline or summary as vocabulary provenance", () => {
    expect(
      readingCaptureProvenance({
        url: "https://publisher.example/story",
        title: "Publisher headline",
        summary: "A source summary that should remain transient.",
      }),
    ).toStrictEqual({
      pageUrl: "https://publisher.example/story",
      pageTitle: null,
      contextSentence: null,
      contextBefore: null,
      contextAfter: null,
      anchorData: {},
    });
  });

  it("Today’s Reading prepares lexical meaning before saving an expression", async () => {
    const requests: VocabularyPreviewRequest[] = [];
    const prepared = await prepareReadingExpressionCapture(
      { id: "outlook", text: "outlook", kind: "WORD" },
      {
        sourceLanguage: "en",
        translationLanguage: "vi",
        contextSentence: "The economic outlook improved after inflation eased.",
        previewVocabularySenses: async (payload) => {
          requests.push(payload);
          return {
            provider: "dictionaryapi+wiktionary",
            meanings: [
              {
                position: 1,
                part_of_speech: "noun",
                meaning_text: "triển vọng",
                definition_en: "the likely future situation",
                recommended: true,
              },
            ],
          };
        },
      },
    );

    expect(requests).toStrictEqual([
      {
        text: "outlook",
        source_language: "en",
        translation_language: "vi",
        item_type: "WORD",
        context_sentence: "The economic outlook improved after inflation eased.",
      },
    ]);
    expect(prepared?.enrichmentReady).toBe(true);
    expect(prepared?.preferredSense).toStrictEqual({
      position: 1,
      part_of_speech: "noun",
      definition_en: "the likely future situation",
    });
  });

  it("Today’s Reading still saves when lexical preview is temporarily unavailable", async () => {
    const prepared = await prepareReadingExpressionCapture(
      { text: "under pressure", kind: "COLLOCATION" },
      {
        sourceLanguage: "en",
        translationLanguage: "vi",
        previewVocabularySenses: async () => {
          throw new Error("provider unavailable");
        },
      },
    );

    expect(prepared?.text).toBe("under pressure");
    expect(prepared?.itemType).toBe("COLLOCATION");
    expect(prepared?.preferredSense).toBe(null);
    expect(prepared?.enrichmentReady).toBe(false);
  });

  it("Today’s Reading saves a dynamic phrase even when CEFR is intentionally blank", async () => {
    const requests: VocabularyPreviewRequest[] = [];
    const prepared = await prepareReadingExpressionCapture(
      { id: "dynamic-1", text: "strong demand", kind: "PHRASE", cefr_level: "", dynamic: true },
      {
        sourceLanguage: "en",
        translationLanguage: "vi",
        contextSentence: "Factories continue to see strong demand.",
        previewVocabularySenses: async (payload) => {
          requests.push(payload);
          return { meanings: [] };
        },
      },
    );

    expect(prepared?.text).toBe("strong demand");
    expect(prepared?.itemType).toBe("PHRASE");
    expect(prepared?.enrichmentReady).toBe(false);
    expect(requests[0]?.item_type).toBe("PHRASE");
  });
});
