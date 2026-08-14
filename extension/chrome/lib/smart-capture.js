import { normalizePreferredSense } from "./capture.js";

export const SMART_CAPTURE_SCRIPT_ID = "vade-smart-capture";
export const SMART_CAPTURE_HTTPS_PATTERN = "https://*/*";
export const SMART_CAPTURE_LOCAL_MATCHES = ["http://localhost/*", "http://127.0.0.1/*"];
export const SMART_CAPTURE_PREVIEW_LIMIT = 4;

export function buildSmartCaptureCopy(i18n, { sourceLanguage = "en", translationLanguage = "vi" } = {}) {
  const t = (key, params = {}) => i18n.t(key, params);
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
    savedForPair: t("smart.savedForPair", { source: String(sourceLanguage || "en").toUpperCase(), target: String(translationLanguage || "vi").toUpperCase() }),
    savedInVade: t("smart.savedInVade"),
    meaningEnriching: t("smart.meaningEnriching"),
    open: t("smart.open"),
    openDetails: t("smart.openDetails"),
    readyToSave: t("smart.readyToSave", { source: String(sourceLanguage || "en").toUpperCase(), target: String(translationLanguage || "vi").toUpperCase() }),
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
    stateLearning: t("smart.stateLearning")
  });
}

export function normalizeSmartTerm(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim().toLocaleLowerCase();
}

export function buildSmartIndex(items = []) {
  const out = [];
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
      enrichmentStatus: item.enrichment_status || "PENDING"
    });
  }
  return out;
}

export function findSmartIndexItem(index, text, { sourceLanguage = "", translationLanguage = "" } = {}) {
  const normalized = normalizeSmartTerm(text);
  if (!normalized) return null;
  const source = String(sourceLanguage || "").toLowerCase();
  const target = String(translationLanguage || "").toLowerCase();
  return (Array.isArray(index) ? index : []).find((item) => {
    if (item?.normalized !== normalized) return false;
    if (source && String(item.sourceLanguage || "").toLowerCase() !== source) return false;
    if (target && String(item.translationLanguage || "").toLowerCase() !== target) return false;
    return true;
  }) || null;
}

export function buildSmartSensePreview(preview = {}, limit = SMART_CAPTURE_PREVIEW_LIMIT) {
  const meanings = (Array.isArray(preview?.meanings) ? preview.meanings : [])
    .map((meaning) => normalizePreviewSense(meaning))
    .filter(Boolean);
  const recommended = meanings.find((meaning) => meaning.recommended) || meanings[0] || null;
  const bounded = [];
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
    senses: bounded
  });
}

function normalizePreviewSense(meaning) {
  const position = Number(meaning?.position);
  const meaningText = String(meaning?.meaning_text || "").trim();
  if (!Number.isInteger(position) || position < 1 || position > 20 || !meaningText) return null;
  const partOfSpeech = String(meaning?.part_of_speech || "").trim();
  const definitionEn = String(meaning?.definition_en || "").replace(/\s+/g, " ").trim();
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
      definition_en: definitionEn
    })
  });
}
