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

export function notificationOptions(iconUrl = "icons/icon128.png") {
  return {
    type: "basic",
    iconUrl,
    title: "vade review is ready",
    message: "You have vocabulary due for review.",
    priority: 0
  };
}
