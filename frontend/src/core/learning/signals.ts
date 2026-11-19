/** Aggregated mistake evidence for one practice target, as returned by the server. */
export interface MistakeSummary {
  readonly domain?: string;
  readonly target_key?: string;
  readonly attempts?: number;
  readonly mistakes?: number;
  readonly recent_wrong?: number;
  readonly accuracy?: number;
}

export type PracticeMetadataValue = string | number | boolean | null | undefined;

export interface PracticeEvent {
  domain: string;
  activity: string;
  target_key: string;
  contrast_key: string;
  correct: boolean;
  duration_ms: number | null;
  occurred_at: string;
  metadata: Record<string, unknown>;
}

export interface PracticeEventInput {
  domain: string;
  activity: string;
  targetKey?: unknown;
  contrastKey?: unknown;
  correct?: unknown;
  durationMS?: number | null;
  metadata?: Record<string, unknown> | null;
}

export function mistakePriority(item: MistakeSummary = {}): number {
  const attempts = Math.max(1, Number(item.attempts || 0));
  const mistakes = Math.max(0, Number(item.mistakes || 0));
  const recentWrong = Math.max(0, Number(item.recent_wrong || 0));
  const errorRate = mistakes / attempts;
  return recentWrong * 100 + errorRate * 20 + mistakes;
}

export function rankByMistakes<T>(
  items: readonly T[] = [],
  summaries: readonly MistakeSummary[] | null = [],
  keyForItem: (item: T) => unknown = (item) => (item as { id?: unknown } | null | undefined)?.id,
): T[] {
  const priority = new Map<string, number>();
  for (const summary of summaries || []) {
    const key = String(summary?.target_key || "");
    if (!key) continue;
    priority.set(key, Math.max(priority.get(key) || 0, mistakePriority(summary)));
  }
  return [...items].sort((left, right) => {
    const rightScore = priority.get(String(keyForItem(right) || "")) || 0;
    const leftScore = priority.get(String(keyForItem(left) || "")) || 0;
    return rightScore - leftScore;
  });
}

export function practiceEvent({
  domain,
  activity,
  targetKey,
  contrastKey = "",
  correct,
  durationMS = null,
  metadata = {},
}: PracticeEventInput): PracticeEvent {
  return {
    domain,
    activity,
    target_key: String(targetKey || "").slice(0, 160),
    contrast_key: String(contrastKey || "").slice(0, 160),
    correct: correct === true,
    duration_ms: durationMS == null ? null : Math.max(0, Math.min(3600000, Number(durationMS) || 0)),
    occurred_at: new Date().toISOString(),
    metadata: Object.fromEntries(
      Object.entries(metadata || {})
        .slice(0, 8)
        .map(([key, value]) => [String(key).slice(0, 64), typeof value === "string" ? value.slice(0, 160) : value]),
    ),
  };
}
