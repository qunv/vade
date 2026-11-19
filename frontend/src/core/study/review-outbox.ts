// Port of extension/chrome/lib/review-outbox.js. Answers are written here
// before any network call; `client_review_id` makes resends idempotent and the
// server rejects stale `schedule_version`s with 409, which is reconciled (dropped)
// rather than treated as a failure.
import type { StorageArea } from "../storage-area";
import type { ReviewSubmission } from "./review";

const OUTBOX_PREFIX = "reviewOutbox:";
const FAILED_PREFIX = "reviewFailedOutbox:";
const MAX_ITEMS = 500;

export interface ReviewOutboxEntry extends ReviewSubmission {
  readonly createdAt: number;
  readonly attempts: number;
  readonly lastError?: string;
}

export interface ReviewFlushResult<T> {
  sent: number;
  conflicts: number;
  pending: number;
  failed: number;
  results: { cardId: string; clientReviewId: string; result: T }[];
}

export class ReviewQueueFullError extends Error {
  constructor() {
    super("Review queue is full; reconnect before reviewing more cards");
    this.name = "ReviewQueueFullError";
  }
}

export async function enqueueReview(
  submission: ReviewSubmission,
  storage: StorageArea,
  now = Date.now(),
): Promise<ReviewOutboxEntry> {
  if (!submission?.clientReviewId || !submission.cardId || !submission.payload) {
    throw new Error("Invalid review submission");
  }
  const state = await storage.get(null);
  if (entries(state, OUTBOX_PREFIX).length >= MAX_ITEMS) throw new ReviewQueueFullError();
  const entry: ReviewOutboxEntry = { ...submission, createdAt: now, attempts: 0 };
  await storage.set({ [`${OUTBOX_PREFIX}${submission.clientReviewId}`]: entry });
  return entry;
}

export async function flushReviewOutbox<T>(
  send: (cardId: string, payload: ReviewSubmission["payload"]) => Promise<T>,
  storage: StorageArea,
): Promise<ReviewFlushResult<T>> {
  const state = await storage.get(null);
  const queued = entries(state, OUTBOX_PREFIX).sort((a, b) => a.value.createdAt - b.value.createdAt);
  let sent = 0;
  let conflicts = 0;
  const results: ReviewFlushResult<T>["results"] = [];
  for (const { key, value } of queued) {
    try {
      const result = await send(value.cardId, value.payload);
      await storage.remove(key);
      sent += 1;
      results.push({ cardId: value.cardId, clientReviewId: value.clientReviewId, result });
    } catch (error) {
      const next: ReviewOutboxEntry = { ...value, attempts: value.attempts + 1, lastError: safeMessage(error) };
      const status = errorField(error, "status");
      if (status === 409) {
        // Another device already moved this card on: drop the stale local answer.
        await storage.remove(key);
        conflicts += 1;
      } else if (errorField(error, "retriable") === false) {
        await storage.remove(key);
        await storage.set({ [`${FAILED_PREFIX}${value.clientReviewId}`]: next });
      } else {
        await storage.set({ [key]: next });
      }
    }
  }
  return { sent, conflicts, ...(await finalizeReviewOutboxStatus(storage)), results };
}

export async function getReviewOutboxStatus(storage: StorageArea): Promise<{ pending: number; failed: number }> {
  const state = await storage.get(null);
  return { pending: entries(state, OUTBOX_PREFIX).length, failed: entries(state, FAILED_PREFIX).length };
}

function entries(state: Record<string, unknown>, prefix: string): { key: string; value: ReviewOutboxEntry }[] {
  return Object.entries(state)
    .filter(([key]) => key.startsWith(prefix))
    .map(([key, value]) => ({ key, value: value as ReviewOutboxEntry }));
}

async function finalizeReviewOutboxStatus(storage: StorageArea) {
  const state = await storage.get(null);
  const pending = entries(state, OUTBOX_PREFIX).length;
  const failed = entries(state, FAILED_PREFIX).sort((a, b) => a.value.createdAt - b.value.createdAt);
  if (failed.length > MAX_ITEMS) await storage.remove(failed.slice(0, failed.length - MAX_ITEMS).map((x) => x.key));
  return { pending, failed: Math.min(failed.length, MAX_ITEMS) };
}

function errorField(error: unknown, field: "status" | "retriable"): unknown {
  return typeof error === "object" && error !== null ? (error as Record<string, unknown>)[field] : undefined;
}

function safeMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? "Unknown error");
  return message.slice(0, 300);
}
