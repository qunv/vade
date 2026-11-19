// Pure helpers ported from extension/chrome/lib/vocabulary-ui.js and lib/practice.js.
import type { Meaning, VocabularyDetail } from "../api/library";

/** Up to 8 unique synonyms, whitespace-normalized. */
export function senseSynonyms(meaning: Pick<Meaning, "synonyms">): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of meaning.synonyms ?? []) {
    const value = String(raw ?? "")
      .replace(/\s+/g, " ")
      .trim();
    const key = value.toLocaleLowerCase();
    if (!value || seen.has(key)) continue;
    seen.add(key);
    out.push(value);
    if (out.length >= 8) break;
  }
  return out;
}

export function primaryPracticeMeaning(detail: Pick<VocabularyDetail, "custom_meaning" | "meanings">): string {
  if (detail.custom_meaning) return detail.custom_meaning;
  const meanings = detail.meanings;
  return (
    meanings.find((item) => item.is_primary)?.meaning_text ??
    meanings.find((item) => item.selected)?.meaning_text ??
    meanings[0]?.meaning_text ??
    ""
  );
}

export function primaryPhonetic(detail: Pick<VocabularyDetail, "item">): string {
  const pronunciations = detail.item.pronunciations ?? [];
  return (pronunciations.find((p) => p.is_primary) ?? pronunciations[0])?.phonetic ?? "";
}

export function primaryPartOfSpeech(meanings: readonly Meaning[]): string {
  return (meanings.find((m) => m.is_primary) ?? meanings[0])?.part_of_speech ?? "";
}

export function parseTags(value: string): string[] {
  return value
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}

/**
 * Builds the meanings PATCH from the checkbox/radio state: at least one meaning
 * must stay selected, and a primary is chosen among the selected ones.
 * Returns null when nothing is selected (the server would reject it).
 */
export function meaningSelection(
  meanings: readonly Pick<Meaning, "id">[],
  selected: ReadonlySet<string>,
  primaryId: string | null,
): { id: string; selected: boolean; is_primary: boolean }[] | null {
  if (!meanings.some((m) => selected.has(m.id))) return null;
  const primary =
    primaryId && selected.has(primaryId) ? primaryId : (meanings.find((m) => selected.has(m.id))?.id ?? null);
  return meanings.map((m) => ({ id: m.id, selected: selected.has(m.id), is_primary: m.id === primary }));
}
