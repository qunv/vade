import test from "node:test";
import assert from "node:assert/strict";
import { enqueueReview, flushReviewOutbox, getReviewOutboxStatus } from "../lib/review-outbox.js";

class FakeStorage {
  constructor() { this.state = {}; this.getCalls = 0; }
  async get(keys) {
    this.getCalls += 1;
    if (keys == null) return structuredClone(this.state);
    const list = Array.isArray(keys) ? keys : [keys];
    return Object.fromEntries(list.filter((key) => key in this.state).map((key) => [key, structuredClone(this.state[key])]));
  }
  async set(values) { Object.assign(this.state, structuredClone(values)); }
  async remove(keys) { for (const key of Array.isArray(keys) ? keys : [keys]) delete this.state[key]; }
}

function submission(id = "r1") {
  return { cardId: "card-1", clientReviewId: id, payload: { client_review_id: id, rating: 3, schedule_version: 1 } };
}

test("offline review survives in persistent outbox", async () => {
  const storage = new FakeStorage();
  await enqueueReview(submission(), storage, 1);
  const result = await flushReviewOutbox(async () => {
    const error = new Error("offline");
    error.retriable = true;
    throw error;
  }, storage);
  assert.deepEqual(result, { sent: 0, conflicts: 0, pending: 1, failed: 0, results: [] });
});

test("successful review is removed from outbox", async () => {
  const storage = new FakeStorage();
  await enqueueReview(submission(), storage, 1);
  let sentPayload;
  const serverResult = { due_at: "2026-08-12T12:00:00Z", scheduled_days: 3 };
  const result = await flushReviewOutbox(async (cardId, payload) => { sentPayload = { cardId, payload }; return serverResult; }, storage);
  assert.equal(result.sent, 1);
  assert.equal(result.conflicts, 0);
  assert.equal(result.pending, 0);
  assert.equal(result.failed, 0);
  assert.equal(sentPayload.cardId, "card-1");
  assert.equal(sentPayload.payload.client_review_id, "r1");
  assert.deepEqual(result.results, [{ cardId: "card-1", clientReviewId: "r1", result: serverResult }]);
});

test("review flush uses one initial and one final storage snapshot", async () => {
  const storage = new FakeStorage();
  await enqueueReview(submission("a"), storage, 1);
  await enqueueReview(submission("b"), storage, 2);
  storage.getCalls = 0;
  await flushReviewOutbox(async () => ({ ok: true }), storage);
  assert.equal(storage.getCalls, 2);
});

test("schedule conflict is reconciled without leaving a failed item", async () => {
  const storage = new FakeStorage();
  await enqueueReview(submission(), storage, 1);
  const result = await flushReviewOutbox(async () => {
    const error = new Error("VOCAB_SCHEDULE_CONFLICT");
    error.status = 409;
    error.retriable = false;
    throw error;
  }, storage);
  assert.deepEqual(result, { sent: 0, conflicts: 1, pending: 0, failed: 0, results: [] });
  assert.deepEqual(await getReviewOutboxStatus(storage), { pending: 0, failed: 0 });
});
