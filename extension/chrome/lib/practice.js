export function normalizePracticeAnswer(value) {
  return String(value || "").normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

export function checkPracticeAnswer(answer, expected) {
  const actual = normalizePracticeAnswer(answer);
  const want = normalizePracticeAnswer(expected);
  return Boolean(actual && want && actual === want);
}

export function buildCloze(context, term) {
  const source = String(context || "").trim();
  const target = String(term || "").trim();
  if (!source || !target) return "";
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`\\b${escaped}\\b`, "giu");
  if (pattern.test(source)) return source.replace(pattern, "_____");
  return source;
}

export function primaryPracticeMeaning(detail) {
  if (detail?.custom_meaning) return detail.custom_meaning;
  const meanings = Array.isArray(detail?.meanings) ? detail.meanings : [];
  return meanings.find((item) => item.is_primary)?.meaning_text || meanings.find((item) => item.selected)?.meaning_text || meanings[0]?.meaning_text || "";
}
