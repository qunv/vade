import test from "node:test";
import assert from "node:assert/strict";
import { prepareReadingExpressionCapture } from "../lib/reading-capture.js";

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
