import test from "node:test";
import assert from "node:assert/strict";
import { buildReviewSubmission, formatReviewInterval, notificationOptions, selectReviewAlarmTime } from "../lib/review.js";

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

test("system notification is privacy generic", () => {
  const options = notificationOptions("icon.png");
  assert.equal(options.title, "vade review is ready");
  assert.equal(options.message, "You have vocabulary due for review.");
  assert.equal(options.iconUrl, "icon.png");
  assert.doesNotMatch(options.title + options.message, /display_text|meaning|context/i);
});
