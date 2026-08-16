import { inferItemType, normalizeSelectedText } from "./capture.js";
import { buildSmartSensePreview } from "./smart-capture.js";

export async function prepareReadingExpressionCapture(expression, {
  sourceLanguage,
  translationLanguage,
  contextSentence = null,
  previewVocabularySenses
} = {}) {
  const text = normalizeSelectedText(expression?.text);
  if (!text) return null;

  const itemType = expression?.kind === "COLLOCATION" ? "COLLOCATION" : (expression?.kind || inferItemType(text));
  let preferredSense = null;
  let enrichmentReady = false;

  if (typeof previewVocabularySenses === "function") {
    try {
      const preview = await previewVocabularySenses({
        text,
        source_language: sourceLanguage,
        translation_language: translationLanguage,
        item_type: itemType,
        context_sentence: contextSentence || null
      });
      const sense = buildSmartSensePreview(preview, 1).senses[0] || null;
      preferredSense = sense?.preferredSense || null;
      enrichmentReady = Boolean(sense?.meaningText);
    } catch {
      // Reading capture remains retry-safe even when lexical preview is temporarily unavailable.
    }
  }

  return { text, itemType, preferredSense, enrichmentReady };
}
