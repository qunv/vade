import { getI18n } from "./i18n.js";

const t = (key, params = {}) => getI18n().t(key, params);
const RECENT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export function vocabularyStatus(item, now = Date.now()) {
  if (item?.learning_state === "NEW" || item?.introduced_at === null) return { label: t("status.new"), className: "new" };
  const dueAt = item?.due_at ? Date.parse(item.due_at) : NaN;
  if (Number.isFinite(dueAt) && dueAt <= now) return { label: t("status.due"), className: "due" };
  if (Number(item?.schedule_version || 0) <= 1 && !item?.introduced_at) return { label: t("status.new"), className: "new" };
  return { label: t("status.learning"), className: "learning" };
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
  if (!Number.isFinite(timestamp)) return t("saved.base");
  const elapsed = Math.max(0, now - timestamp);
  const minutes = Math.floor(elapsed / 60000);
  if (minutes < 1) return t("saved.justNow");
  if (minutes < 60) return t("saved.minutesAgo", { count: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t("saved.hoursAgo", { count: hours });
  const days = Math.floor(hours / 24);
  if (days < 7) return t("saved.daysAgo", { count: days });
  return t("saved.onDate", { date: getI18n().formatDate(new Date(timestamp), { month: "short", day: "numeric" }) });
}
