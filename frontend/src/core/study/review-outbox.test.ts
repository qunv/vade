// Ported from extension/chrome/tests/review-outbox.test.js.
import { describe, expect, it } from "vitest";
import { ApiError } from "../api/errors";
import { createMemoryStorageArea, type StorageArea } from "../storage-area";
import { enqueueReview, flushReviewOutbox, getReviewOutboxStatus } from "./review-outbox";
import type { ReviewSubmission } from "./review";

function countingStorage() {
  const inner = createMemoryStorageArea();
  const storage: StorageArea & { getCalls: number } = {
    getCalls: 0,
    get(keys) {
      storage.getCalls += 1;
      return inner.get(keys);
    },
    set: (values) => inner.set(values),
    remove: (keys) => inner.remove(keys),
  };
  return storage;
}

function submission(id = "r1"): ReviewSubmission {
  return {
    cardId: "card-1",
    clientReviewId: id,
    payload: {
      client_review_id: id,
      rating: 3,
      schedule_version: 1,
      reviewed_at: "2026-08-08T00:00:00Z",
      response_data: {},
    },
  };
}

describe("review outbox", () => {
  it("offline review survives in persistent outbox", async () => {
    const storage = countingStorage();
    await enqueueReview(submission(), storage, 1);
    const result = await flushReviewOutbox(async () => {
      throw new ApiError({ code: "CLIENT_NETWORK_ERROR" });
    }, storage);
    expect(result).toStrictEqual({ sent: 0, conflicts: 0, pending: 1, failed: 0, results: [] });
  });

  it("successful review is removed from outbox", async () => {
    const storage = countingStorage();
    await enqueueReview(submission(), storage, 1);
    const sent: { cardId: string; payload: unknown }[] = [];
    const serverResult = { due_at: "2026-08-12T12:00:00Z", scheduled_days: 3 };
    const result = await flushReviewOutbox(async (cardId, payload) => {
      sent.push({ cardId, payload });
      return serverResult;
    }, storage);
    expect(result).toMatchObject({ sent: 1, conflicts: 0, pending: 0, failed: 0 });
    expect(sent[0]?.cardId).toBe("card-1");
    expect(sent[0]?.payload).toMatchObject({ client_review_id: "r1" });
    expect(result.results).toStrictEqual([{ cardId: "card-1", clientReviewId: "r1", result: serverResult }]);
  });

  it("review flush uses one initial and one final storage snapshot", async () => {
    const storage = countingStorage();
    await enqueueReview(submission("a"), storage, 1);
    await enqueueReview(submission("b"), storage, 2);
    storage.getCalls = 0;
    await flushReviewOutbox(async () => ({ ok: true }), storage);
    expect(storage.getCalls).toBe(2);
  });

  it("schedule conflict is reconciled without leaving a failed item", async () => {
    const storage = countingStorage();
    await enqueueReview(submission(), storage, 1);
    const result = await flushReviewOutbox(async () => {
      throw new ApiError({ code: "VOCAB_SCHEDULE_CONFLICT", status: 409 });
    }, storage);
    expect(result).toStrictEqual({ sent: 0, conflicts: 1, pending: 0, failed: 0, results: [] });
    expect(await getReviewOutboxStatus(storage)).toStrictEqual({ pending: 0, failed: 0 });
  });

  it("non-retriable errors move the answer to the failed list", async () => {
    const storage = countingStorage();
    await enqueueReview(submission(), storage, 1);
    const result = await flushReviewOutbox(async () => {
      throw new ApiError({ code: "VOCAB_REVIEW_NOT_FOUND", status: 404 });
    }, storage);
    expect(result).toMatchObject({ pending: 0, failed: 1 });
  });
});
