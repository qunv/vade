import { mistakePriority } from "./learning-signals.js";

export function buildDailyFocus({ home = {}, mistakes = [], readingPick = null, labelForMistake = (item) => item?.target_key || "" } = {}) {
  const due = Math.max(0, Number(home?.due_count || 0));
  const cards = [];
  if (due > 0) cards.push({ kind: "study", subtype: "due", count: due, href: "#/review" });

  const ranked = [...(Array.isArray(mistakes) ? mistakes : [])]
    .filter((item) => Number(item?.mistakes || 0) > 0)
    .sort((left, right) => mistakePriority(right) - mistakePriority(left));
  const selectedBuckets = new Set();
  const recoveryLimit = cards.some((item) => item.kind === "study") ? 2 : 3;
  for (const item of ranked) {
    const bucket = focusBucket(item);
    if (!bucket || selectedBuckets.has(bucket)) continue;
    selectedBuckets.add(bucket);
    cards.push({
      kind: "recovery",
      bucket,
      domain: String(item.domain || ""),
      label: labelForMistake(item),
      mistakes: Math.max(0, Number(item.mistakes || 0)),
      attempts: Math.max(0, Number(item.attempts || 0)),
      recentWrong: Math.max(0, Number(item.recent_wrong || 0)),
      accuracy: Number(item.accuracy || 0),
      href: focusRoute(item)
    });
    if (selectedBuckets.size >= recoveryLimit) break;
  }

  if (readingPick?.title) {
    cards.push({
      kind: "reading",
      title: String(readingPick.title),
      source: String(readingPick.source_name || readingPick.source || ""),
      href: "#/reading"
    });
  }
  return cards.slice(0, 4);
}

export function visibleCoachCards(cards = []) {
  return (Array.isArray(cards) ? cards : []).filter((card) => card.kind !== "study");
}

export function completionCoachCards(cards = []) {
  const optional = visibleCoachCards(cards);
  const firstRecovery = optional.find((card) => card.kind === "recovery");
  const reading = optional.find((card) => card.kind === "reading");
  if (firstRecovery && reading) return [firstRecovery, reading];
  return optional.slice(0, 2);
}

export function coachStudyAnchor(cards = []) {
  return (Array.isArray(cards) ? cards : []).find((card) => card.kind === "study") || null;
}

export function selectCoachReadingPick(digest = {}) {
  const articles = Array.isArray(digest?.articles) ? digest.articles : [];
  return [...articles]
    .filter((article) => String(article?.title || "").trim())
    .sort((left, right) => {
      const leftRank = Number(left?.recommended_rank || 0) || Number.MAX_SAFE_INTEGER;
      const rightRank = Number(right?.recommended_rank || 0) || Number.MAX_SAFE_INTEGER;
      return leftRank - rightRank;
    })[0] || null;
}

export function focusBucket(item = {}) {
  const domain = String(item.domain || "");
  const target = String(item.target_key || "");
  if (domain === "GRAMMAR" || (domain === "WRITING" && target.startsWith("transform:"))) return "structure";
  if (domain === "PRONUNCIATION" || domain === "LISTENING") return "listening";
  if (domain === "VOCABULARY" || (domain === "WRITING" && (target.startsWith("word:") || target.startsWith("recall:")))) return "production";
  if (domain === "SPEAKING") return "speaking";
  return "";
}

export function focusRoute(item = {}) {
  const bucket = focusBucket(item);
  if (bucket === "structure") return String(item.domain || "") === "WRITING" ? "#/grammar?tab=produce" : "#/grammar?tab=practice";
  if (bucket === "listening") return String(item.domain || "") === "PRONUNCIATION" ? "#/ipa?tab=practice" : "#/ipa?tab=listening";
  if (bucket === "production") return "#/library";
  if (bucket === "speaking") return "#/ipa?tab=speaking";
  return "#/mistakes";
}
