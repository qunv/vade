import test from "node:test";
import assert from "node:assert/strict";
import { prepareReadingExpressionCapture, readingCaptureProvenance } from "../lib/reading-capture.js";

test("Today’s Reading does not persist source headline or summary as vocabulary provenance", () => {
  assert.deepEqual(readingCaptureProvenance({
    url: "https://publisher.example/story",
    title: "Publisher headline",
    summary: "A source summary that should remain transient."
  }), {
    pageUrl: "https://publisher.example/story",
    pageTitle: null,
    contextSentence: null,
    contextBefore: null,
    contextAfter: null,
    anchorData: {}
  });
});

test("Today’s Reading prepares lexical meaning before saving an expression", async () => {
  let request = null;
  const prepared = await prepareReadingExpressionCapture(
    { id: "outlook", text: "outlook", kind: "WORD" },
    {
      sourceLanguage: "en",
      translationLanguage: "vi",
      contextSentence: "The economic outlook improved after inflation eased.",
      previewVocabularySenses: async (payload) => {
        request = payload;
        return {
          provider: "dictionaryapi+mymemory",
          meanings: [
            {
              position: 1,
              part_of_speech: "noun",
              meaning_text: "triển vọng",
              definition_en: "the likely future situation",
              recommended: true
            }
          ]
        };
      }
    }
  );

  assert.deepEqual(request, {
    text: "outlook",
    source_language: "en",
    translation_language: "vi",
    item_type: "WORD",
    context_sentence: "The economic outlook improved after inflation eased."
  });
  assert.equal(prepared.enrichmentReady, true);
  assert.deepEqual(prepared.preferredSense, {
    position: 1,
    part_of_speech: "noun",
    definition_en: "the likely future situation"
  });
});

test("Today’s Reading still saves when lexical preview is temporarily unavailable", async () => {
  const prepared = await prepareReadingExpressionCapture(
    { text: "under pressure", kind: "COLLOCATION" },
    {
      sourceLanguage: "en",
      translationLanguage: "vi",
      previewVocabularySenses: async () => { throw new Error("provider unavailable"); }
    }
  );

  assert.equal(prepared.text, "under pressure");
  assert.equal(prepared.itemType, "COLLOCATION");
  assert.equal(prepared.preferredSense, null);
  assert.equal(prepared.enrichmentReady, false);
});

test("Today’s Reading saves a dynamic phrase even when CEFR is intentionally blank", async () => {
  let request = null;
  const prepared = await prepareReadingExpressionCapture(
    { id: "dynamic-1", text: "strong demand", kind: "PHRASE", cefr_level: "", dynamic: true },
    {
      sourceLanguage: "en",
      translationLanguage: "vi",
      contextSentence: "Factories continue to see strong demand.",
      previewVocabularySenses: async (payload) => {
        request = payload;
        return { meanings: [] };
      }
    }
  );

  assert.equal(prepared.text, "strong demand");
  assert.equal(prepared.itemType, "PHRASE");
  assert.equal(prepared.enrichmentReady, false);
  assert.equal(request.item_type, "PHRASE");
});
