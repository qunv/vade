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
  const [entry] = await enqueueReviews([submission], storage, now);
  if (!entry) throw new Error("Invalid review submission");
  return entry;
}

/** Store a whole wave before attempting delivery. A retry keeps its original answer. */
export async function enqueueReviews(
  submissions: readonly ReviewSubmission[],
  storage: StorageArea,
  now = Date.now(),
): Promise<ReviewOutboxEntry[]> {
  if (!submissions.length) return [];
  const state = await storage.get(null);
  const records: Record<string, ReviewOutboxEntry> = {};
  for (const submission of submissions) {
    if (!submission?.clientReviewId || !submission.cardId || !submission.payload)
      throw new Error("Invalid review submission");
    const key = OUTBOX_PREFIX + submission.clientReviewId;
    records[key] = (state[key] as ReviewOutboxEntry | undefined) ?? { ...submission, createdAt: now, attempts: 0 };
  }
  const added = Object.keys(records).filter((key) => !(key in state)).length;
  if (entries(state, OUTBOX_PREFIX).length + added > MAX_ITEMS) throw new ReviewQueueFullError();
  await storage.set(records);
  return Object.values(records);
}

export async function pendingReviewCards(storage: StorageArea): Promise<Set<string>> {
  return new Set(entries(await storage.get(null), OUTBOX_PREFIX).map(({ value }) => value.cardId));
}

export async function flushReviewOutbox<T>(
  send: (cardId: string, payload: ReviewSubmission["payload"]) => Promise<T>,
  storage: StorageArea,
  onlyIds?: ReadonlySet<string>,
): Promise<ReviewFlushResult<T>> {
  const state = await storage.get(null);
  const selected = (entry: { value: ReviewOutboxEntry }) => !onlyIds || onlyIds.has(entry.value.clientReviewId);
  const queued = entries(state, OUTBOX_PREFIX)
    .filter(selected)
    .sort((a, b) => a.value.createdAt - b.value.createdAt);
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
  return { sent, conflicts, ...(await finalizeReviewOutboxStatus(storage, onlyIds)), results };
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

async function finalizeReviewOutboxStatus(storage: StorageArea, onlyIds?: ReadonlySet<string>) {
  const state = await storage.get(null);
  const selected = (entry: { value: ReviewOutboxEntry }) => !onlyIds || onlyIds.has(entry.value.clientReviewId);
  const pending = entries(state, OUTBOX_PREFIX).filter(selected).length;
  const failed = entries(state, FAILED_PREFIX).sort((a, b) => a.value.createdAt - b.value.createdAt);
  if (failed.length > MAX_ITEMS) await storage.remove(failed.slice(0, failed.length - MAX_ITEMS).map((x) => x.key));
  return { pending, failed: failed.slice(-MAX_ITEMS).filter(selected).length };
}

function errorField(error: unknown, field: "status" | "retriable"): unknown {
  return typeof error === "object" && error !== null ? (error as Record<string, unknown>)[field] : undefined;
}

function safeMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? "Unknown error");
  return message.slice(0, 300);
}
