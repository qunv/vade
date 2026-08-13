import { getI18n } from "./i18n.js";

const t = (key, params = {}) => getI18n().t(key, params);

export const REVIEW_ALARM = "vade-review-due";
export const REVIEW_SAFETY_ALARM = "vade-review-safety-sync";
export const REVIEW_NOTIFICATION = "vade-review-due";
export const REVIEW_SAFETY_PERIOD_MINUTES = 15;

export function selectReviewAlarmTime(nextDue, now = Date.now()) {
  if (!nextDue?.notifications_enabled || !nextDue?.notify_at) return null;
  const parsed = Date.parse(nextDue.notify_at);
  if (!Number.isFinite(parsed)) throw new Error("Server returned an invalid notify_at");
  return Math.max(now + 1000, parsed);
}

export function buildReviewSubmission(card, rating, {
  installationId = null,
  clientReviewId = crypto.randomUUID(),
  reviewedAt = new Date().toISOString(),
  durationMs = null,
  responseData = {}
} = {}) {
  if (!card?.card_id || !Number.isInteger(card.schedule_version) || card.schedule_version < 1) {
    throw new Error("Review card is missing its schedule version");
  }
  const numericRating = Number(rating);
  if (![1, 2, 3, 4].includes(numericRating)) throw new Error("Review rating must be 1..4");
  return {
    cardId: card.card_id,
    clientReviewId,
    payload: {
      client_review_id: clientReviewId,
      installation_id: installationId || undefined,
      rating: numericRating,
      reviewed_at: reviewedAt,
      schedule_version: card.schedule_version,
      duration_ms: durationMs == null ? undefined : Math.max(0, Math.round(durationMs)),
      response_data: responseData || {}
    }
  };
}

export function formatReviewInterval(preview, now = Date.now()) {
  if (!preview?.due_at) return "—";
  const due = Date.parse(preview.due_at);
  if (!Number.isFinite(due)) return "—";
  const seconds = Math.max(0, Math.round((due - now) / 1000));
  if (seconds < 90) return t("time.minutesShort", { count: Math.max(1, Math.round(seconds / 60)) });
  const minutes = Math.round(seconds / 60);
  if (minutes < 90) return t("time.minutesShort", { count: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 36) return t("time.hoursShort", { count: hours });
  const days = Math.max(1, Math.round(hours / 24));
  if (days < 45) return t("time.daysShort", { count: days });
  const months = Math.round(days / 30);
  if (months < 18) return t("time.monthsShort", { count: months });
  return t("time.yearsShort", { count: Math.round(days / 365) });
}

export function formatDueRelative(dueAt, now = Date.now()) {
  const due = dueAt ? Date.parse(dueAt) : NaN;
  if (!Number.isFinite(due)) return "";
  if (due <= now) return t("time.dueNow");
  return t("time.inInterval", { interval: formatReviewInterval({ due_at: dueAt }, now) });
}

export function formatDueRelativeInline(dueAt, now = Date.now()) {
  const due = dueAt ? Date.parse(dueAt) : NaN;
  if (!Number.isFinite(due)) return "";
  if (due <= now) return t("time.now");
  return t("time.inIntervalInline", { interval: formatReviewInterval({ due_at: dueAt }, now) });
}

export function formatReviewDate(value) {
  const date = value ? new Date(value) : null;
  if (!date || !Number.isFinite(date.getTime())) return "";
  return getI18n().formatDate(date, { dateStyle: "medium", timeStyle: "short" });
}

export function ratingLabel(rating) {
  return [t("rating.again"), t("rating.hard"), t("rating.good"), t("rating.easy")][Number(rating) - 1] || t("status.review");
}

export function formatNextReviewFeedback(review, rating, now = Date.now()) {
  if (!review?.due_at) return t("review.saved");
  const relative = formatDueRelativeInline(review.due_at, now);
  const absolute = formatReviewDate(review.due_at);
  return t("review.nextFeedback", { rating: ratingLabel(rating), relative, absolute: absolute ? ` · ${absolute}` : "" });
}

export function reviewEmptyMessage(source, authenticated) {
  if (!authenticated) return t("review.empty.signedOut");
  if (source === "notification-stale") return t("review.empty.stale");
  if (source === "notification-pending-sync") return t("review.empty.pendingSync");
  if (source === "notification-error") return t("review.empty.error");
  if (source === "notification-signed-out") return t("review.empty.reminderSignedOut");
  return t("review.empty.default");
}

export function buildReviewPresentation(card) {
  const type = String(card?.card_type || "RECALL_MEANING").toUpperCase();
  const term = String(card?.display_text || t("review.presentation.vocabulary")).trim();
  const meaning = String(card?.custom_meaning || card?.primary_meaning || t("review.presentation.meaningPending")).trim();
  const partOfSpeech = String(card?.part_of_speech || "").trim();
  if (type === "RECALL_TERM") {
    return {
      type, mode: t("review.modeRecallTerm"), prompt: meaning, answer: term, answerLabel: t("review.answerEnglishTerm"), direction: "reverse",
      hint: partOfSpeech || t("review.hintRecallTerm"), canPronounceBeforeReveal: false
    };
  }
  if (type === "CLOZE") {
    return {
      type, mode: t("review.modeCloze"), prompt: clozePrompt(card?.context_sentence, term), answer: term, answerLabel: t("review.answerMissingTerm"), direction: "context",
      hint: partOfSpeech || t("review.hintCloze"), canPronounceBeforeReveal: false
    };
  }
  return {
    type: "RECALL_MEANING", mode: t("review.modeRecallMeaning"), prompt: term, answer: meaning, answerLabel: t("review.answerMeaningLabel"), direction: "forward",
    hint: [partOfSpeech, card?.context_sentence].filter(Boolean).join(" · ") || t("review.hintMeaning"),
    canPronounceBeforeReveal: true
  };
}

export function clozePrompt(context, term) {
  const sentence = String(context || "").trim();
  const target = String(term || "").trim();
  if (!sentence || !target) return t("review.presentation.recallMissing");
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const replaced = sentence.replace(new RegExp(`\\b${escaped}\\b`, "i"), "______");
  return replaced === sentence ? `______ · ${sentence}` : replaced;
}

export function notificationOptions(iconUrl = "icons/icon128.png", i18n = getI18n()) {
  return {
    type: "basic",
    iconUrl,
    title: i18n.t("notification.reviewReadyTitle"),
    message: i18n.t("notification.reviewReadyMessage"),
    priority: 0
  };
}
