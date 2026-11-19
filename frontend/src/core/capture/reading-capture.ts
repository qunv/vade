import type { ReadingArticle, ReadingExpression } from "../reading/reading-ui";
import { inferItemType, normalizeSelectedText, type PreferredSense } from "./capture";
import { buildSmartSensePreview, type SmartPreviewInput } from "./smart-capture";

export interface ReadingCaptureProvenance {
  readonly pageUrl: string | null;
  readonly pageTitle: null;
  readonly contextSentence: null;
  readonly contextBefore: null;
  readonly contextAfter: null;
  readonly anchorData: Record<string, never>;
}

export interface VocabularyPreviewRequest {
  readonly text: string;
  readonly source_language: string | undefined;
  readonly translation_language: string | undefined;
  readonly item_type: string;
  readonly context_sentence: string | null;
}

export interface ReadingCaptureOptions {
  readonly sourceLanguage?: string;
  readonly translationLanguage?: string;
  readonly contextSentence?: string | null;
  readonly previewVocabularySenses?: (request: VocabularyPreviewRequest) => Promise<SmartPreviewInput>;
}

export interface PreparedReadingCapture {
  readonly text: string;
  readonly itemType: string;
  readonly preferredSense: PreferredSense | null;
  readonly enrichmentReady: boolean;
}

export function readingCaptureProvenance(article: ReadingArticle = {}): ReadingCaptureProvenance {
  // Today’s Reading may use a source excerpt transiently for ranking and sense
  // disambiguation, but persistent vocabulary provenance should retain only the
  // canonical link. Do not archive a source headline or RSS description.
  return {
    pageUrl: article?.url ?? null,
    pageTitle: null,
    contextSentence: null,
    contextBefore: null,
    contextAfter: null,
    anchorData: {},
  };
}

export async function prepareReadingExpressionCapture(
  expression: ReadingExpression | null | undefined,
  { sourceLanguage, translationLanguage, contextSentence = null, previewVocabularySenses }: ReadingCaptureOptions = {},
): Promise<PreparedReadingCapture | null> {
  const text = normalizeSelectedText(expression?.text);
  if (!text) return null;

  const itemType = expression?.kind === "COLLOCATION" ? "COLLOCATION" : expression?.kind || inferItemType(text);
  let preferredSense: PreferredSense | null = null;
  let enrichmentReady = false;

  if (typeof previewVocabularySenses === "function") {
    try {
      const preview = await previewVocabularySenses({
        text,
        source_language: sourceLanguage,
        translation_language: translationLanguage,
        item_type: itemType,
        context_sentence: contextSentence || null,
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
