// Port of extension/chrome/lib/review.js. Display helpers take the active I18n
// instead of a global, so React re-renders them when the UI language changes.
// The server stays authoritative for every schedule value shown here.
import type { I18n } from "../i18n/types";

export const REVIEW_ALARM = "vade-review-due";
export const REVIEW_SAFETY_ALARM = "vade-review-safety-sync";
export const REVIEW_NOTIFICATION = "vade-review-due";
export const REVIEW_SAFETY_PERIOD_MINUTES = 15;

export type ReviewRating = 1 | 2 | 3 | 4;
export type CardType = "RECALL_MEANING" | "RECALL_TERM" | "CLOZE";

/** A study card as returned by /v1/study/queue and /v1/reviews/due. */
export interface ReviewCard {
  readonly card_id: string;
  readonly card_type?: string;
  readonly schedule_version: number;
  readonly is_new?: boolean;
  readonly display_text?: string | null;
  readonly primary_meaning?: string | null;
  readonly custom_meaning?: string | null;
  readonly phonetic?: string | null;
  readonly part_of_speech?: string | null;
  readonly context_sentence?: string | null;
  readonly example_sentence?: string | null;
  readonly example_translation?: string | null;
  readonly source_language?: string | null;
  readonly translation_language?: string | null;
  readonly user_vocabulary_id?: string;
  readonly due_at?: string | null;
  readonly [field: string]: unknown;
}

export interface ReviewSchedulePoint {
  readonly due_at?: string | null;
  readonly rating?: number;
}

export interface NextDue {
  readonly notifications_enabled?: boolean;
  readonly notify_at?: string | null;
}

export interface ReviewSubmission {
  readonly cardId: string;
  readonly clientReviewId: string;
  readonly payload: {
    readonly client_review_id: string;
    readonly installation_id?: string;
    readonly rating: ReviewRating;
    readonly reviewed_at: string;
    readonly schedule_version: number;
    readonly duration_ms?: number;
    readonly response_data: Readonly<Record<string, unknown>>;
  };
}

export interface ReviewPresentation {
  readonly type: CardType;
  readonly prompt: string;
  readonly answer: string;
  readonly direction: "forward" | "reverse" | "context";
  readonly hint: string;
  readonly canPronounceBeforeReveal: boolean;
}

export function selectReviewAlarmTime(nextDue: NextDue | null | undefined, now = Date.now()): number | null {
  if (!nextDue?.notifications_enabled || !nextDue.notify_at) return null;
  const parsed = Date.parse(nextDue.notify_at);
  if (!Number.isFinite(parsed)) throw new Error("Server returned an invalid notify_at");
  return Math.max(now + 1000, parsed);
}

export function buildReviewSubmission(
  card: Pick<ReviewCard, "card_id" | "schedule_version">,
  rating: number,
  {
    installationId = null,
    clientReviewId = crypto.randomUUID(),
    reviewedAt = new Date().toISOString(),
    durationMs = null,
    responseData = {},
  }: {
    installationId?: string | null;
    clientReviewId?: string;
    reviewedAt?: string;
    durationMs?: number | null;
    responseData?: Readonly<Record<string, unknown>>;
  } = {},
): ReviewSubmission {
  if (!card?.card_id || !Number.isInteger(card.schedule_version) || card.schedule_version < 1) {
    throw new Error("Review card is missing its schedule version");
  }
  if (!isRating(rating)) throw new Error("Review rating must be 1..4");
  return {
    cardId: card.card_id,
    clientReviewId,
    payload: {
      client_review_id: clientReviewId,
      installation_id: installationId || undefined,
      rating,
      reviewed_at: reviewedAt,
      schedule_version: card.schedule_version,
      duration_ms: durationMs == null ? undefined : Math.max(0, Math.round(durationMs)),
      response_data: responseData || {},
    },
  };
}

export function isRating(value: number): value is ReviewRating {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

export function formatReviewInterval(
  i18n: I18n,
  preview: ReviewSchedulePoint | null | undefined,
  now = Date.now(),
): string {
  if (!preview?.due_at) return "—";
  const due = Date.parse(preview.due_at);
  if (!Number.isFinite(due)) return "—";
  const seconds = Math.max(0, Math.round((due - now) / 1000));
  if (seconds < 90) return i18n.t("time.minutesShort", { count: Math.max(1, Math.round(seconds / 60)) });
  const minutes = Math.round(seconds / 60);
  if (minutes < 90) return i18n.t("time.minutesShort", { count: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 36) return i18n.t("time.hoursShort", { count: hours });
  const days = Math.max(1, Math.round(hours / 24));
  if (days < 45) return i18n.t("time.daysShort", { count: days });
  const months = Math.round(days / 30);
  if (months < 18) return i18n.t("time.monthsShort", { count: months });
  return i18n.t("time.yearsShort", { count: Math.round(days / 365) });
}

export function formatDueRelative(i18n: I18n, dueAt: string | null | undefined, now = Date.now()): string {
  const due = dueAt ? Date.parse(dueAt) : NaN;
  if (!Number.isFinite(due)) return "";
  if (due <= now) return i18n.t("time.dueNow");
  return i18n.t("time.inInterval", { interval: formatReviewInterval(i18n, { due_at: dueAt }, now) });
}

export function formatDueRelativeInline(i18n: I18n, dueAt: string | null | undefined, now = Date.now()): string {
  const due = dueAt ? Date.parse(dueAt) : NaN;
  if (!Number.isFinite(due)) return "";
  if (due <= now) return i18n.t("time.now");
  return i18n.t("time.inIntervalInline", { interval: formatReviewInterval(i18n, { due_at: dueAt }, now) });
}

export function formatReviewDate(i18n: I18n, value: string | null | undefined): string {
  if (!value) return "";
  return i18n.formatDate(value, { dateStyle: "medium", timeStyle: "short" });
}

export function ratingLabel(i18n: I18n, rating: number): string {
  const keys = ["rating.again", "rating.hard", "rating.good", "rating.easy"];
  return i18n.t(keys[rating - 1] ?? "status.review");
}

export function formatNextReviewFeedback(
  i18n: I18n,
  review: ReviewSchedulePoint | null | undefined,
  rating: number,
  now = Date.now(),
): string {
  if (!review?.due_at) return i18n.t("review.saved");
  const relative = formatDueRelativeInline(i18n, review.due_at, now);
  const absolute = formatReviewDate(i18n, review.due_at);
  return i18n.t("review.nextFeedback", {
    rating: ratingLabel(i18n, rating),
    relative,
    absolute: absolute ? ` · ${absolute}` : "",
  });
}

export function reviewEmptyMessage(i18n: I18n, source: string | undefined, authenticated: boolean): string {
  if (!authenticated) return i18n.t("review.empty.signedOut");
  if (source === "notification-stale") return i18n.t("review.empty.stale");
  if (source === "notification-pending-sync") return i18n.t("review.empty.pendingSync");
  if (source === "notification-error") return i18n.t("review.empty.error");
  if (source === "notification-signed-out") return i18n.t("review.empty.reminderSignedOut");
  return i18n.t("review.empty.default");
}

/**
 * Decides what the card shows before and after reveal. Recall-term and cloze
 * cards must not leak the English answer (no pronunciation, IPA or context).
 */
export function buildReviewPresentation(i18n: I18n, card: ReviewCard): ReviewPresentation {
  const type = String(card.card_type || "RECALL_MEANING").toUpperCase();
  const term = String(card.display_text || i18n.t("review.presentation.vocabulary")).trim();
  const meaning = String(
    card.custom_meaning || card.primary_meaning || i18n.t("review.presentation.meaningPending"),
  ).trim();
  const partOfSpeech = String(card.part_of_speech || "").trim();
  if (type === "RECALL_TERM") {
    return {
      type,
      prompt: meaning,
      answer: term,
      direction: "reverse",
      hint: partOfSpeech || i18n.t("review.hintRecallTerm"),
      canPronounceBeforeReveal: false,
    };
  }
  if (type === "CLOZE") {
    return {
      type,
      prompt: clozePrompt(i18n, card.context_sentence, term),
      answer: term,
      direction: "context",
      hint: partOfSpeech || i18n.t("review.hintCloze"),
      canPronounceBeforeReveal: false,
    };
  }
  return {
    type: "RECALL_MEANING",
    prompt: term,
    answer: meaning,
    direction: "forward",
    hint: [partOfSpeech, card.context_sentence].filter(Boolean).join(" · ") || i18n.t("review.hintMeaning"),
    canPronounceBeforeReveal: true,
  };
}

export function clozePrompt(i18n: I18n, context: string | null | undefined, term: string | null | undefined): string {
  const sentence = String(context || "").trim();
  const target = String(term || "").trim();
  if (!sentence || !target) return i18n.t("review.presentation.recallMissing");
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const replaced = sentence.replace(new RegExp(`\\b${escaped}\\b`, "i"), "______");
  return replaced === sentence ? `______ · ${sentence}` : replaced;
}

export function notificationOptions(i18n: I18n, iconUrl = "icons/icon128.png") {
  return {
    type: "basic" as const,
    iconUrl,
    title: i18n.t("notification.reviewReadyTitle"),
    message: i18n.t("notification.reviewReadyMessage"),
    priority: 0,
  };
}
