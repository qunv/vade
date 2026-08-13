import test from "node:test";
import assert from "node:assert/strict";
import { buildReviewPresentation, buildReviewSubmission, clozePrompt, formatDueRelative, formatDueRelativeInline, formatNextReviewFeedback, formatReviewInterval, notificationOptions, reviewEmptyMessage, selectReviewAlarmTime } from "../lib/review.js";
import { initializeI18n } from "../lib/i18n.js";

test("review alarm uses server notify_at and honors disabled delivery", () => {
  const now = Date.parse("2026-08-08T14:00:00Z");
  assert.equal(selectReviewAlarmTime({ notifications_enabled: false, notify_at: "2026-08-08T15:00:00Z" }, now), null);
  assert.equal(selectReviewAlarmTime({ notifications_enabled: true, notify_at: null }, now), null);
  assert.equal(selectReviewAlarmTime({ notifications_enabled: true, notify_at: "2026-08-08T15:00:00Z" }, now), Date.parse("2026-08-08T15:00:00Z"));
  assert.equal(selectReviewAlarmTime({ notifications_enabled: true, notify_at: "2026-08-08T13:00:00Z" }, now), now + 1000);
});

test("review submission preserves server schedule version", () => {
  const submission = buildReviewSubmission({ card_id: "card-a", schedule_version: 7 }, 3, {
    installationId: "install-a",
    clientReviewId: "review-a",
    reviewedAt: "2026-08-08T14:00:00Z",
    durationMs: 1234
  });
  assert.equal(submission.cardId, "card-a");
  assert.equal(submission.payload.client_review_id, "review-a");
  assert.equal(submission.payload.rating, 3);
  assert.equal(submission.payload.schedule_version, 7);
  assert.equal(submission.payload.duration_ms, 1234);
});

test("server preview intervals render compactly without client scheduling", () => {
  const now = Date.parse("2026-08-09T12:00:00Z");
  assert.equal(formatReviewInterval({ due_at: "2026-08-09T12:06:00Z" }, now), "6m");
  assert.equal(formatReviewInterval({ due_at: "2026-08-11T12:00:00Z" }, now), "2d");
});

test("adaptive review presentations hide English answers before reveal", () => {
  const base = { display_text: "resilient", primary_meaning: "kiên cường", phonetic: "/rɪˈzɪliənt/", part_of_speech: "adjective", context_sentence: "The economy remained resilient during the crisis." };
  const recognition = buildReviewPresentation({ ...base, card_type: "RECALL_MEANING" });
  assert.equal(recognition.prompt, "resilient");
  assert.equal(recognition.answer, "kiên cường");
  assert.equal(recognition.canPronounceBeforeReveal, true);
  const productive = buildReviewPresentation({ ...base, card_type: "RECALL_TERM" });
  assert.equal(productive.prompt, "kiên cường");
  assert.equal(productive.answer, "resilient");
  assert.equal(productive.canPronounceBeforeReveal, false);
  assert.doesNotMatch(productive.hint, /resilient/i);
  const cloze = buildReviewPresentation({ ...base, card_type: "CLOZE" });
  assert.equal(cloze.answer, "resilient");
  assert.match(cloze.prompt, /______/);
  assert.doesNotMatch(cloze.prompt, /\bresilient\b/i);
  assert.equal(cloze.canPronounceBeforeReveal, false);
});

test("cloze prompt is deterministic when source context is incomplete", () => {
  assert.equal(clozePrompt("No exact token here.", "resilient"), "______ · No exact token here.");
  assert.equal(clozePrompt(null, "resilient"), "Recall the missing term: ______");
});

test("system notification is privacy generic", () => {
  const options = notificationOptions("icon.png");
  assert.equal(options.title, "Vade review is ready");
  assert.equal(options.message, "You have vocabulary due for review.");
  assert.equal(options.iconUrl, "icon.png");
  assert.doesNotMatch(options.title + options.message, /display_text|meaning|context/i);
});


test("Vietnamese review formatters localize relative time, ratings and empty states without changing due_at", async () => {
  await initializeI18n({ preference: "vi", browserLocales: [], root: null });
  const now = Date.parse("2026-08-11T12:00:00Z");
  const dueAt = "2026-08-15T12:00:00Z";
  assert.equal(formatReviewInterval({ due_at: dueAt }, now), "4ng");
  assert.equal(formatDueRelative(dueAt, now), "Sau 4ng");
  assert.equal(formatDueRelativeInline(dueAt, now), "sau 4ng");
  assert.match(formatNextReviewFeedback({ due_at: dueAt }, 3, now), /^Tốt · Ôn lại sau 4ng · /);
  assert.match(reviewEmptyMessage("notification-stale", true), /không còn đến hạn/i);
  assert.equal(clozePrompt(null, "resilient"), "Nhớ lại từ còn thiếu: ______");
  await initializeI18n({ preference: "en", browserLocales: [], root: null });
});

test("system notification uses the selected UI locale without exposing vocabulary", async () => {
  await initializeI18n({ preference: "vi", browserLocales: [], root: null });
  const options = notificationOptions("icon.png");
  assert.equal(options.title, "Đã đến lúc ôn với Vade");
  assert.equal(options.message, "Bạn có từ vựng đến hạn cần ôn.");
  assert.doesNotMatch(options.title + options.message, /resilient|display_text|context/i);
  await initializeI18n({ preference: "en", browserLocales: [], root: null });
});

test("authoritative review result becomes clear next-review feedback", () => {
  const now = Date.parse("2026-08-11T12:00:00Z");
  assert.equal(formatDueRelative("2026-08-15T12:00:00Z", now), "In 4d");
  const feedback = formatNextReviewFeedback({ due_at: "2026-08-15T12:00:00Z" }, 3, now);
  assert.match(feedback, /^Good · Next review in 4d · /);
  assert.equal(reviewEmptyMessage("notification-stale", true), "This reminder is no longer due. Your schedule changed before the notification was opened.");
  assert.match(reviewEmptyMessage("notification-error", true), /could not load/i);
});
