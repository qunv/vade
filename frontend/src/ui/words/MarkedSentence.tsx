/** Mark the first whole occurrence while keeping the original text selectable. */
export function MarkedSentence({ text, term }: { text: string; term?: string | null }) {
  const words = term?.trim().split(/\s+/);
  if (!words?.[0]) return text;

  const literal = words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
  const match = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${literal}(?![\\p{L}\\p{M}\\p{N}])`, "iu").exec(text);
  if (!match) return text;

  return (
    <>
      {text.slice(0, match.index)}
      <mark>{match[0]}</mark>
      {text.slice(match.index + match[0].length)}
    </>
  );
}
