import { normalizePreferredSense, type PreferredSense } from "./capture";

export interface SmartCaptureCopy {
  readonly listen: string;
  readonly checkingIndex: string;
  readonly lookupPrivacy: string;
  readonly checking: string;
  readonly unavailable: string;
  readonly contextMenuFallback: string;
  readonly close: string;
  readonly signIn: string;
  readonly signInCopy: string;
  readonly openVade: string;
  readonly saved: string;
  readonly savedForPair: string;
  readonly savedInVade: string;
  readonly meaningEnriching: string;
  readonly open: string;
  readonly openDetails: string;
  readonly readyToSave: string;
  readonly lookingUpMeaning: string;
  readonly lookupMeaningCopy: string;
  readonly chooseMeaning: string;
  readonly recommended: string;
  readonly previewUnavailable: string;
  readonly saveBackground: string;
  readonly save: string;
  readonly saveSelection: string;
  readonly saving: string;
  readonly savedLocalPending: string;
  readonly enrichmentQueued: string;
  readonly retrySave: string;
  readonly dialogA11y: string;
  readonly stateNew: string;
  readonly stateDue: string;
  readonly stateMature: string;
  readonly stateDifficult: string;
  readonly stateLearning: string;
}

/** Minimal translator contract needed to build the copy; the real i18n runtime lives outside `core`. */
export interface SmartCaptureTranslator {
  t(key: string, params?: Record<string, string | number>): string;
}

export interface SmartCaptureLanguages {
  readonly sourceLanguage?: string;
  readonly translationLanguage?: string;
}

/** A saved-vocabulary record as returned by the server index endpoint. */
export interface SmartIndexSource {
  readonly id?: string | null;
  readonly display_text?: string;
  readonly normalized_text?: string;
  readonly custom_meaning?: string | null;
  readonly primary_meaning?: string | null;
  readonly source_language?: string;
  readonly translation_language?: string;
  readonly phonetic?: string | null;
  readonly learning_state?: string | null;
  readonly introduced_at?: string | null;
  readonly enrichment_status?: string | null;
}

export interface SmartIndexItem {
  readonly normalized: string;
  readonly id: string | null;
  readonly displayText: string;
  readonly primaryMeaning: string;
  readonly sourceLanguage: string;
  readonly translationLanguage: string;
  readonly phonetic: string;
  readonly learningState: string;
  readonly enrichmentStatus: string;
}

export interface SmartPreviewMeaning {
  readonly position?: number;
  readonly part_of_speech?: string;
  readonly meaning_text?: string;
  readonly definition_text?: string;
  readonly definition_en?: string;
  readonly example_sentence?: string;
  readonly recommended?: boolean;
}

export interface SmartPreviewInput {
  readonly provider?: string;
  readonly partial?: boolean;
  readonly meanings?: readonly SmartPreviewMeaning[] | null;
}

export interface SmartSense {
  readonly position: number;
  readonly partOfSpeech: string;
  readonly meaningText: string;
  readonly definitionText: string;
  readonly definitionEn: string;
  readonly exampleSentence: string;
  readonly recommended: boolean;
  readonly preferredSense: PreferredSense | null;
}

export interface SmartSensePreview {
  readonly provider: string;
  readonly partial: boolean;
  readonly selectedPosition: number | null;
  readonly senses: SmartSense[];
}

export const SMART_CAPTURE_SCRIPT_ID = "vade-smart-capture";
export const SMART_CAPTURE_HTTPS_PATTERN = "https://*/*";
export const SMART_CAPTURE_LOCAL_MATCHES: readonly string[] = ["http://localhost/*", "http://127.0.0.1/*"];
export const SMART_CAPTURE_PREVIEW_LIMIT = 4;

export function buildSmartCaptureCopy(
  i18n: SmartCaptureTranslator,
  { sourceLanguage = "en", translationLanguage = "vi" }: SmartCaptureLanguages = {},
): SmartCaptureCopy {
  const t = (key: string, params: Record<string, string | number> = {}) => i18n.t(key, params);
  return Object.freeze({
    listen: t("smart.listen"),
    checkingIndex: t("smart.checkingIndex"),
    lookupPrivacy: t("smart.lookupPrivacy"),
    checking: t("smart.checking"),
    unavailable: t("smart.unavailable"),
    contextMenuFallback: t("smart.contextMenuFallback"),
    close: t("smart.close"),
    signIn: t("smart.signIn"),
    signInCopy: t("smart.signInCopy"),
    openVade: t("smart.openVade"),
    saved: t("smart.saved"),
    savedForPair: t("smart.savedForPair", {
      source: String(sourceLanguage || "en").toUpperCase(),
      target: String(translationLanguage || "vi").toUpperCase(),
    }),
    savedInVade: t("smart.savedInVade"),
    meaningEnriching: t("smart.meaningEnriching"),
    open: t("smart.open"),
    openDetails: t("smart.openDetails"),
    readyToSave: t("smart.readyToSave", {
      source: String(sourceLanguage || "en").toUpperCase(),
      target: String(translationLanguage || "vi").toUpperCase(),
    }),
    lookingUpMeaning: t("smart.lookingUpMeaning"),
    lookupMeaningCopy: t("smart.lookupMeaningCopy"),
    chooseMeaning: t("smart.chooseMeaning"),
    recommended: t("smart.recommended"),
    previewUnavailable: t("smart.previewUnavailable"),
    saveBackground: t("smart.saveBackground"),
    save: t("smart.save"),
    saveSelection: t("smart.saveSelection"),
    saving: t("smart.saving"),
    savedLocalPending: t("smart.savedLocalPending"),
    enrichmentQueued: t("smart.enrichmentQueued"),
    retrySave: t("smart.retrySave"),
    dialogA11y: t("smart.dialogA11y"),
    stateNew: t("smart.stateNew"),
    stateDue: t("smart.stateDue"),
    stateMature: t("smart.stateMature"),
    stateDifficult: t("smart.stateDifficult"),
    stateLearning: t("smart.stateLearning"),
  });
}

export function normalizeSmartTerm(value: unknown): string {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase();
}

export function buildSmartIndex(items: readonly SmartIndexSource[] = []): SmartIndexItem[] {
  const out: SmartIndexItem[] = [];
  for (const item of Array.isArray(items) ? items : []) {
    const normalized = normalizeSmartTerm(item?.normalized_text || item?.display_text);
    if (!normalized) continue;
    out.push({
      normalized,
      id: item.id || null,
      displayText: item.display_text || item.normalized_text || "",
      primaryMeaning: item.custom_meaning || item.primary_meaning || "",
      sourceLanguage: String(item.source_language || "").toLowerCase(),
      translationLanguage: String(item.translation_language || "").toLowerCase(),
      phonetic: item.phonetic || "",
      learningState: item.learning_state || (item.introduced_at ? "LEARNING" : "NEW"),
      enrichmentStatus: item.enrichment_status || "PENDING",
    });
  }
  return out;
}

export function findSmartIndexItem(
  index: readonly SmartIndexItem[] | null | undefined,
  text: unknown,
  { sourceLanguage = "", translationLanguage = "" }: SmartCaptureLanguages = {},
): SmartIndexItem | null {
  const normalized = normalizeSmartTerm(text);
  if (!normalized) return null;
  const source = String(sourceLanguage || "").toLowerCase();
  const target = String(translationLanguage || "").toLowerCase();
  return (
    (Array.isArray(index) ? index : []).find((item) => {
      if (item?.normalized !== normalized) return false;
      if (source && String(item.sourceLanguage || "").toLowerCase() !== source) return false;
      if (target && String(item.translationLanguage || "").toLowerCase() !== target) return false;
      return true;
    }) || null
  );
}

export function buildSmartSensePreview(
  preview: SmartPreviewInput | null = {},
  limit: number = SMART_CAPTURE_PREVIEW_LIMIT,
): SmartSensePreview {
  const meanings = (Array.isArray(preview?.meanings) ? preview.meanings : [])
    .map((meaning) => normalizePreviewSense(meaning))
    .filter((meaning): meaning is SmartSense => meaning !== null);
  const recommended = meanings.find((meaning) => meaning.recommended) || meanings[0] || null;
  const bounded: SmartSense[] = [];
  if (recommended) bounded.push(recommended);
  for (const meaning of meanings) {
    if (bounded.length >= Math.max(1, Number(limit) || SMART_CAPTURE_PREVIEW_LIMIT)) break;
    if (meaning.position === recommended?.position) continue;
    bounded.push(meaning);
  }
  return Object.freeze({
    provider: String(preview?.provider || ""),
    partial: preview?.partial === true,
    selectedPosition: recommended?.position || null,
    senses: bounded,
  });
}

function normalizePreviewSense(meaning: SmartPreviewMeaning | null | undefined): SmartSense | null {
  const position = Number(meaning?.position);
  const meaningText = String(meaning?.meaning_text || "").trim();
  if (!Number.isInteger(position) || position < 1 || position > 20 || !meaningText) return null;
  const partOfSpeech = String(meaning?.part_of_speech || "").trim();
  const definitionEn = String(meaning?.definition_en || "")
    .replace(/\s+/g, " ")
    .trim();
  return Object.freeze({
    position,
    partOfSpeech,
    meaningText,
    definitionText: String(meaning?.definition_text || "").trim(),
    definitionEn,
    exampleSentence: String(meaning?.example_sentence || "").trim(),
    recommended: meaning?.recommended === true,
    preferredSense: normalizePreferredSense({
      position,
      part_of_speech: partOfSpeech,
      definition_en: definitionEn,
    }),
  });
}
