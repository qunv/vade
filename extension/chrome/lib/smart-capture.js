export const SMART_CAPTURE_SCRIPT_ID = "vade-smart-capture";
export const SMART_CAPTURE_HTTPS_PATTERN = "https://*/*";
export const SMART_CAPTURE_LOCAL_MATCHES = ["http://localhost/*", "http://127.0.0.1/*"];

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
    savedInVade: t("smart.savedInVade"),
    meaningEnriching: t("smart.meaningEnriching"),
    open: t("smart.open"),
    openDetails: t("smart.openDetails"),
    readyToSave: t("smart.readyToSave", { source: String(sourceLanguage || "en").toUpperCase(), target: String(translationLanguage || "vi").toUpperCase() }),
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
      phonetic: item.phonetic || "",
      learningState: item.learning_state || (item.introduced_at ? "LEARNING" : "NEW"),
      enrichmentStatus: item.enrichment_status || "PENDING"
    });
  }
  return out;
}

export function findSmartIndexItem(index, text) {
  const normalized = normalizeSmartTerm(text);
  if (!normalized) return null;
  return (Array.isArray(index) ? index : []).find((item) => item?.normalized === normalized) || null;
}
