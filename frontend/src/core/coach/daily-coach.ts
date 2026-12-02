import { mistakePriority, type MistakeSummary } from "../learning/signals";

export type FocusBucket = "structure" | "listening" | "production" | "speaking";

export interface StudyCoachCard {
  readonly kind: "study";
  readonly subtype: "due";
  readonly count: number;
  readonly href: string;
}

export interface RecoveryCoachCard {
  readonly kind: "recovery";
  readonly bucket: FocusBucket;
  readonly domain: string;
  readonly label: string;
  readonly mistakes: number;
  readonly attempts: number;
  readonly recentWrong: number;
  readonly accuracy: number;
  readonly href: string;
}

export interface ReadingCoachCard {
  readonly kind: "reading";
  readonly title: string;
  readonly source: string;
  readonly href: string;
}

export type CoachCard = StudyCoachCard | RecoveryCoachCard | ReadingCoachCard;

export interface CoachReadingPick {
  readonly title?: string;
  readonly publisher?: string;
  readonly source_name?: string;
  readonly source?: string;
}

export interface DailyFocusInput {
  readonly home?: { readonly due_count?: number; readonly new_available?: number } | null;
  readonly mistakes?: readonly MistakeSummary[] | null;
  readonly readingPick?: CoachReadingPick | null;
  readonly labelForMistake?: (item: MistakeSummary) => string;
}

export function buildDailyFocus({
  home = {},
  mistakes = [],
  readingPick = null,
  labelForMistake = (item) => item?.target_key || "",
}: DailyFocusInput = {}): CoachCard[] {
  const due = Math.max(0, Number(home?.due_count || 0));
  const cards: CoachCard[] = [];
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
      href: focusRoute(item),
    });
    if (selectedBuckets.size >= recoveryLimit) break;
  }

  if (readingPick?.title) {
    cards.push({
      kind: "reading",
      title: String(readingPick.title),
      source: String(readingPick.publisher || readingPick.source_name || readingPick.source || "").trim(),
      href: "#/reading",
    });
  }
  return cards.slice(0, 4);
}

export function visibleCoachCards<T extends { readonly kind: string }>(cards: readonly T[] = []): T[] {
  return (Array.isArray(cards) ? cards : []).filter((card) => card.kind !== "study");
}

export function completionCoachCards<T extends { readonly kind: string }>(cards: readonly T[] = []): T[] {
  const optional = visibleCoachCards(cards);
  const firstRecovery = optional.find((card) => card.kind === "recovery");
  const reading = optional.find((card) => card.kind === "reading");
  if (firstRecovery && reading) return [firstRecovery, reading];
  return optional.slice(0, 2);
}

export function coachStudyAnchor<T extends { readonly kind: string }>(cards: readonly T[] = []): T | null {
  return (Array.isArray(cards) ? cards : []).find((card) => card.kind === "study") || null;
}

export function selectCoachReadingPick<T extends { readonly title?: string; readonly recommended_rank?: number }>(
  digest: { readonly articles?: readonly T[] | null } | null = {},
): T | null {
  const articles = Array.isArray(digest?.articles) ? digest.articles : [];
  return (
    [...articles]
      .filter((article) => String(article?.title || "").trim())
      .sort((left, right) => {
        const leftRank = Number(left?.recommended_rank || 0) || Number.MAX_SAFE_INTEGER;
        const rightRank = Number(right?.recommended_rank || 0) || Number.MAX_SAFE_INTEGER;
        return leftRank - rightRank;
      })[0] || null
  );
}

export function focusBucket(item: MistakeSummary = {}): FocusBucket | "" {
  const domain = String(item.domain || "");
  const target = String(item.target_key || "");
  if (domain === "GRAMMAR" || (domain === "WRITING" && target.startsWith("transform:"))) return "structure";
  if (domain === "PRONUNCIATION" || domain === "LISTENING") return "listening";
  if (domain === "VOCABULARY" || (domain === "WRITING" && (target.startsWith("word:") || target.startsWith("recall:"))))
    return "production";
  if (domain === "SPEAKING") return "speaking";
  return "";
}

export function focusRoute(item: MistakeSummary = {}): string {
  const bucket = focusBucket(item);
  if (bucket === "structure")
    return String(item.domain || "") === "WRITING" ? "#/grammar?tab=produce" : "#/grammar?tab=practice";
  if (bucket === "listening")
    return String(item.domain || "") === "PRONUNCIATION" ? "#/ipa?tab=practice" : "#/ipa?tab=listening";
  if (bucket === "production") return "#/library";
  if (bucket === "speaking") return "#/ipa?tab=speaking";
  return "#/mistakes";
}
