export interface PracticeMeaning {
  readonly meaning_text?: string;
  readonly is_primary?: boolean;
  readonly selected?: boolean;
}

export interface PracticeMeaningDetail {
  readonly custom_meaning?: string | null;
  readonly meanings?: readonly PracticeMeaning[] | null;
}

export function normalizePracticeAnswer(value: unknown): string {
  return String(value || "")
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase();
}

export function checkPracticeAnswer(answer: unknown, expected: unknown): boolean {
  const actual = normalizePracticeAnswer(answer);
  const want = normalizePracticeAnswer(expected);
  return Boolean(actual && want && actual === want);
}

export function buildCloze(context: unknown, term: unknown): string {
  const source = String(context || "").trim();
  const target = String(term || "").trim();
  if (!source || !target) return "";
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`\\b${escaped}\\b`, "giu");
  if (pattern.test(source)) return source.replace(pattern, "_____");
  return source;
}

export function primaryPracticeMeaning(detail?: PracticeMeaningDetail | null): string {
  if (detail?.custom_meaning) return detail.custom_meaning;
  const meanings = Array.isArray(detail?.meanings) ? detail.meanings : [];
  return (
    meanings.find((item) => item.is_primary)?.meaning_text ||
    meanings.find((item) => item.selected)?.meaning_text ||
    meanings[0]?.meaning_text ||
    ""
  );
}
