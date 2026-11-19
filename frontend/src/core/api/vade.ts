// Typed /v1 endpoints used by the web app. Shapes mirror the Go handlers; fields
// the UI does not read are omitted on purpose.
import type { ReviewCard, ReviewSchedulePoint, ReviewSubmission } from "../study/review";
import type { MistakeSummary } from "../learning/signals";
import type { ReadingArticle, ReadingServerTopic } from "../reading/reading-ui";
import type { ApiClient } from "./client";

export interface LearningPreferences {
  readonly new_cards_per_day?: number;
  readonly auto_play_pronunciation?: boolean;
  readonly preferred_pronunciation_locale?: string;
  readonly [field: string]: unknown;
}

export interface VocabularyListItem {
  readonly id: string;
  readonly display_text?: string | null;
  readonly phonetic?: string | null;
  readonly primary_meaning?: string | null;
  readonly custom_meaning?: string | null;
  readonly part_of_speech?: string | null;
  readonly item_type?: string | null;
  readonly enrichment_status?: string | null;
  readonly learning_state?: string | null;
  readonly favorite?: boolean;
  readonly next_due_at?: string | null;
}

export interface HomeSnapshot {
  readonly due_count: number;
  readonly new_count: number;
  readonly new_available: number;
  readonly introduced_today: number;
  readonly timezone?: string;
  readonly preferences?: LearningPreferences;
  readonly recent: readonly VocabularyListItem[];
}

export interface StudyQueue {
  readonly items: ReviewCard[];
  readonly dueCount: number;
  readonly newAvailable: number;
}

export interface MistakeItem extends MistakeSummary {
  readonly contrast_key?: string;
}

/** GET /v1/reading/today. Article and topic shapes live in core/reading/reading-ui.ts. */
export interface ReadingDigest {
  readonly date?: string;
  readonly articles: ReadingArticle[];
  readonly topics: ReadingServerTopic[];
  readonly stale?: boolean;
  readonly recent_fallback?: boolean;
}

const num = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const list = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};

export async function getHome(api: ApiClient): Promise<HomeSnapshot> {
  const data = record(await api.request("/v1/home"));
  return {
    due_count: num(data.due_count),
    new_count: num(data.new_count),
    new_available: num(data.new_available),
    introduced_today: num(data.introduced_today),
    timezone: typeof data.timezone === "string" ? data.timezone : undefined,
    preferences: record(data.preferences) as LearningPreferences,
    recent: list<VocabularyListItem>(data.recent),
  };
}

export async function getStudyQueue(api: ApiClient, limit = 20): Promise<StudyQueue> {
  const data = record(await api.request(`/v1/study/queue?limit=${encodeURIComponent(limit)}`));
  return { items: list<ReviewCard>(data.items), dueCount: num(data.due_count), newAvailable: num(data.new_available) };
}

export async function getDueReviews(api: ApiClient, limit = 1): Promise<ReviewCard[]> {
  return list<ReviewCard>(record(await api.request(`/v1/reviews/due?limit=${encodeURIComponent(limit)}`)).items);
}

export async function getReviewPreviews(api: ApiClient, cardId: string): Promise<ReviewSchedulePoint[]> {
  return list<ReviewSchedulePoint>(
    record(await api.request(`/v1/reviews/${encodeURIComponent(cardId)}/previews`)).items,
  );
}

export async function sendReview(
  api: ApiClient,
  cardId: string,
  payload: ReviewSubmission["payload"],
): Promise<ReviewSchedulePoint> {
  return record(
    await api.request(`/v1/reviews/${encodeURIComponent(cardId)}/answer`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  ) as ReviewSchedulePoint;
}

export async function getLearningPreferences(api: ApiClient): Promise<LearningPreferences> {
  return record(await api.request("/v1/learning-preferences")) as LearningPreferences;
}

export async function getPracticeMistakes(api: ApiClient, limit = 20, domain = ""): Promise<MistakeItem[]> {
  const params = new URLSearchParams({ limit: String(Math.max(1, Math.min(100, limit))) });
  if (domain) params.set("domain", domain);
  return list<MistakeItem>(record(await api.request(`/v1/practice/mistakes?${params.toString()}`)).items);
}

export async function getTodaysReading(api: ApiClient): Promise<ReadingDigest> {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const data = record(await api.request(`/v1/reading/today?${new URLSearchParams({ timezone }).toString()}`));
  return {
    date: typeof data.date === "string" ? data.date : undefined,
    articles: list<ReadingArticle>(data.articles),
    topics: list<ReadingServerTopic>(data.topics),
    stale: data.stale === true,
    recent_fallback: data.recent_fallback === true,
  };
}

export async function updateLearningPreferences(
  api: ApiClient,
  patch: Partial<LearningPreferences>,
): Promise<LearningPreferences> {
  return record(
    await api.request("/v1/learning-preferences", { method: "PATCH", body: JSON.stringify(patch) }),
  ) as LearningPreferences;
}

/** Review reminder delivery settings (delivered by the Chrome extension; the web has no push yet). */
export interface ReminderPreferences {
  readonly enabled?: boolean;
  readonly timezone?: string;
  readonly quiet_hours_start?: string | null;
  readonly quiet_hours_end?: string | null;
  readonly max_notifications_per_day?: number;
  readonly min_interval_minutes?: number;
}

export async function getReminderPreferences(api: ApiClient): Promise<ReminderPreferences> {
  return record(await api.request("/v1/reminder-preferences")) as ReminderPreferences;
}

export async function updateReminderPreferences(
  api: ApiClient,
  patch: ReminderPreferences,
): Promise<ReminderPreferences> {
  return record(
    await api.request("/v1/reminder-preferences", { method: "PATCH", body: JSON.stringify(patch) }),
  ) as ReminderPreferences;
}

/** GET /v1/progress/overview. The shape is rendered as-is by the Progress screen. */
export async function getProgressOverview(api: ApiClient): Promise<Record<string, unknown>> {
  return record(await api.request("/v1/progress/overview"));
}
