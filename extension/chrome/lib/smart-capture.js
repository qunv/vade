export const SMART_CAPTURE_SCRIPT_ID = "vade-smart-capture";
export const SMART_CAPTURE_HTTPS_PATTERN = "https://*/*";
export const SMART_CAPTURE_LOCAL_MATCHES = ["http://localhost/*", "http://127.0.0.1/*"];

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
