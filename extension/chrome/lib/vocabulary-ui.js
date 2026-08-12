const RECENT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export function vocabularyStatus(item, now = Date.now()) {
  if (item?.learning_state === "NEW" || item?.introduced_at === null) return { label: "New", className: "new" };
  const dueAt = item?.due_at ? Date.parse(item.due_at) : NaN;
  if (Number.isFinite(dueAt) && dueAt <= now) return { label: "Due", className: "due" };
  if (Number(item?.schedule_version || 0) <= 1 && !item?.introduced_at) return { label: "New", className: "new" };
  return { label: "Learning", className: "learning" };
}

export function filterVocabulary(items, query = "", filter = "all", now = Date.now()) {
  const normalizedQuery = String(query || "").trim().toLocaleLowerCase();
  return (Array.isArray(items) ? items : []).filter((item) => {
    const searchable = [item?.display_text, item?.custom_meaning, item?.personal_note]
      .filter(Boolean)
      .join(" ")
      .toLocaleLowerCase();
    if (normalizedQuery && !searchable.includes(normalizedQuery)) return false;
    if (filter === "due") return vocabularyStatus(item, now).className === "due";
    if (filter === "recent") {
      const savedAt = item?.last_saved_at ? Date.parse(item.last_saved_at) : NaN;
      return Number.isFinite(savedAt) && now - savedAt <= RECENT_WINDOW_MS;
    }
    return true;
  });
}

export function senseSynonyms(meaning) {
  const values = Array.isArray(meaning?.synonyms) ? meaning.synonyms : [];
  const out = [];
  const seen = new Set();
  for (const raw of values) {
    const value = String(raw || "").replace(/\s+/g, " ").trim();
    if (!value) continue;
    const key = value.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
    if (out.length >= 8) break;
  }
  return out;
}

export function formatSavedTime(value, now = Date.now()) {
  const timestamp = value ? Date.parse(value) : NaN;
  if (!Number.isFinite(timestamp)) return "Saved";
  const elapsed = Math.max(0, now - timestamp);
  const minutes = Math.floor(elapsed / 60000);
  if (minutes < 1) return "Saved just now";
  if (minutes < 60) return `Saved ${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Saved ${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `Saved ${days}d ago`;
  return `Saved ${new Date(timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
}
