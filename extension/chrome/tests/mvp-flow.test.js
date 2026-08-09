import test from "node:test";
import assert from "node:assert/strict";
import { buildCapturePayload } from "../lib/capture.js";
import { enqueueCapture, flushCaptureOutbox } from "../lib/outbox.js";
import { buildReviewSubmission, selectReviewAlarmTime } from "../lib/review.js";
import { enqueueReview, flushReviewOutbox } from "../lib/review-outbox.js";

class FakeStorage {
  constructor() { this.state = {}; }
  async get(keys) {
    if (keys == null) return structuredClone(this.state);
    const list = Array.isArray(keys) ? keys : [keys];
    return Object.fromEntries(list.filter((key) => key in this.state).map((key) => [key, structuredClone(this.state[key])]));
  }
  async set(values) { Object.assign(this.state, structuredClone(values)); }
  async remove(keys) { for (const key of Array.isArray(keys) ? keys : [keys]) delete this.state[key]; }
}

test("MVP client flow preserves idempotency and server scheduling authority", async () => {
  const storage = new FakeStorage();
  const capture = buildCapturePayload({
    text: "Resilient",
    sourceLanguage: "en",
    translationLanguage: "vi",
    clientCaptureId: "capture-e2e",
    capturedAt: "2026-08-08T14:00:00Z"
  });
  await enqueueCapture(capture, storage, 1);
  let sentCapture;
  const captureFlush = await flushCaptureOutbox(async (payload) => { sentCapture = payload; }, storage);
  assert.equal(captureFlush.pending, 0);
  assert.equal(sentCapture.client_capture_id, "capture-e2e");

  const dueCard = { card_id: "card-e2e", schedule_version: 4 };
  const review = buildReviewSubmission(dueCard, 3, {
    clientReviewId: "review-e2e",
    reviewedAt: "2026-08-08T14:10:00Z",
    durationMs: 900
  });
  await enqueueReview(review, storage, 2);
  let sentReview;
  const reviewFlush = await flushReviewOutbox(async (cardId, payload) => { sentReview = { cardId, payload }; }, storage);
  assert.equal(reviewFlush.pending, 0);
  assert.equal(sentReview.cardId, "card-e2e");
  assert.equal(sentReview.payload.client_review_id, "review-e2e");
  assert.equal(sentReview.payload.schedule_version, 4);

  const serverNextDue = {
    notifications_enabled: true,
    due_at: "2026-08-09T14:00:00Z",
    notify_at: "2026-08-09T15:00:00Z"
  };
  assert.equal(
    selectReviewAlarmTime(serverNextDue, Date.parse("2026-08-08T14:00:00Z")),
    Date.parse(serverNextDue.notify_at)
  );
});
