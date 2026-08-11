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
  if (seconds < 90) return `${Math.max(1, Math.round(seconds / 60))}m`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 90) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 36) return `${hours}h`;
  const days = Math.max(1, Math.round(hours / 24));
  if (days < 45) return `${days}d`;
  const months = Math.round(days / 30);
  if (months < 18) return `${months}mo`;
  return `${Math.round(days / 365)}y`;
}

export function formatDueRelative(dueAt, now = Date.now()) {
  const due = dueAt ? Date.parse(dueAt) : NaN;
  if (!Number.isFinite(due)) return "";
  if (due <= now) return "Due now";
  return `In ${formatReviewInterval({ due_at: dueAt }, now)}`;
}

export function formatReviewDate(value) {
  const date = value ? new Date(value) : null;
  if (!date || !Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function ratingLabel(rating) {
  return ["Again", "Hard", "Good", "Easy"][Number(rating) - 1] || "Review";
}

export function formatNextReviewFeedback(review, rating, now = Date.now()) {
  if (!review?.due_at) return "Review saved.";
  const relative = formatDueRelative(review.due_at, now).replace(/^In /, "in ").replace(/^Due now$/, "now");
  const absolute = formatReviewDate(review.due_at);
  return `${ratingLabel(rating)} · Next review ${relative}${absolute ? ` · ${absolute}` : ""}`;
}

export function reviewEmptyMessage(source, authenticated) {
  if (!authenticated) return "Open the vade extension and sign in first.";
  if (source === "notification-stale") return "This reminder is no longer due. Your schedule changed before the notification was opened.";
  if (source === "notification-pending-sync") return "A previous review is waiting to sync. Reconnect, sync it, then check the updated schedule.";
  if (source === "notification-error") return "vade could not load the due review. Check your connection and try again.";
  if (source === "notification-signed-out") return "This reminder was created before you signed out. Sign in again to continue reviewing.";
  return "No reviews are due and no new words are available today.";
}

export function buildReviewPresentation(card) {
  const type = String(card?.card_type || "RECALL_MEANING").toUpperCase();
  const term = String(card?.display_text || "Vocabulary").trim();
  const meaning = String(card?.custom_meaning || card?.primary_meaning || "Meaning is still being enriched.").trim();
  const partOfSpeech = String(card?.part_of_speech || "").trim();
  if (type === "RECALL_TERM") {
    return {
      type, mode: "Recall the English term", prompt: meaning, answer: term, answerLabel: "English term", direction: "reverse",
      hint: partOfSpeech || "Recall the English term from its meaning.", canPronounceBeforeReveal: false
    };
  }
  if (type === "CLOZE") {
    return {
      type, mode: "Complete the context", prompt: clozePrompt(card?.context_sentence, term), answer: term, answerLabel: "Missing term", direction: "context",
      hint: partOfSpeech || "Recall the missing English term from the sentence.", canPronounceBeforeReveal: false
    };
  }
  return {
    type: "RECALL_MEANING", mode: "Recall the meaning", prompt: term, answer: meaning, answerLabel: "Meaning", direction: "forward",
    hint: [partOfSpeech, card?.context_sentence].filter(Boolean).join(" · ") || "No additional hint was captured for this word.",
    canPronounceBeforeReveal: true
  };
}

export function clozePrompt(context, term) {
  const sentence = String(context || "").trim();
  const target = String(term || "").trim();
  if (!sentence || !target) return "Recall the missing term: ______";
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const replaced = sentence.replace(new RegExp(`\\b${escaped}\\b`, "i"), "______");
  return replaced === sentence ? `______ · ${sentence}` : replaced;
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
