/** Collapses whitespace in a user selection so captures are stored consistently. */
export function normalizeSelection(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}
