export function normalizeSelectedText(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

export function inferItemType(text) {
  return normalizeSelectedText(text).includes(" ") ? "PHRASE" : "WORD";
}

export function applyCapturePrivacy(source = {}, settings = {}) {
  const savePageUrl = settings.savePageUrl !== false;
  const savePageTitle = settings.savePageTitle !== false;
  const saveContext = settings.saveContext !== false;
  return {
    ...source,
    pageUrl: savePageUrl ? source.pageUrl ?? null : null,
    pageTitle: savePageTitle ? source.pageTitle ?? null : null,
    contextSentence: saveContext ? source.contextSentence ?? null : null,
    contextBefore: saveContext ? source.contextBefore ?? null : null,
    contextAfter: saveContext ? source.contextAfter ?? null : null,
    anchorData: saveContext ? source.anchorData || {} : {}
  };
}

export function buildCapturePayload({
  text,
  sourceLanguage,
  translationLanguage,
  customMeaning = null,
  personalNote = null,
  sourceType = "MANUAL",
  pageUrl = null,
  pageTitle = null,
  contextSentence = null,
  contextBefore = null,
  contextAfter = null,
  anchorData = {},
  metadata = {},
  preferredSense = null,
  itemType = null,
  installationId = null,
  clientCaptureId = crypto.randomUUID(),
  capturedAt = new Date().toISOString()
}) {
  const displayText = normalizeSelectedText(text);
  if (!displayText) {
    throw new Error("Vocabulary text is required");
  }
  const captureMetadata = { ...(metadata || {}) };
  const normalizedPreferredSense = normalizePreferredSense(preferredSense);
  if (normalizedPreferredSense) captureMetadata.preferred_sense = normalizedPreferredSense;
  return {
    client_capture_id: clientCaptureId,
    installation_id: installationId || undefined,
    source_language: String(sourceLanguage || "").trim().toLowerCase(),
    translation_language: String(translationLanguage || "").trim().toLowerCase(),
    item_type: normalizeItemType(itemType, displayText),
    text: displayText,
    custom_meaning: emptyToNull(customMeaning),
    personal_note: emptyToNull(personalNote),
    source_type: sourceType,
    page_url: emptyToNull(pageUrl),
    page_title: emptyToNull(pageTitle),
    context_sentence: emptyToNull(contextSentence),
    context_before: emptyToNull(contextBefore),
    context_after: emptyToNull(contextAfter),
    anchor_data: anchorData || {},
    metadata: captureMetadata,
    captured_at: capturedAt
  };
}

export function normalizeItemType(value, text = "") {
  const normalized = String(value || "").trim().toUpperCase();
  return ["WORD", "PHRASE", "IDIOM", "COLLOCATION"].includes(normalized) ? normalized : inferItemType(text);
}

export function normalizePreferredSense(value) {
  if (!value || !Number.isInteger(Number(value.position)) || Number(value.position) < 1 || Number(value.position) > 20) return null;
  return {
    position: Number(value.position),
    part_of_speech: String(value.part_of_speech || "").trim().slice(0, 80),
    definition_en: String(value.definition_en || "").replace(/\s+/g, " ").trim().slice(0, 4096)
  };
}

function emptyToNull(value) {
  if (value == null) return null;
  const normalized = String(value).trim();
  return normalized === "" ? null : normalized;
}
