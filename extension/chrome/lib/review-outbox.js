const OUTBOX_PREFIX = "reviewOutbox:";
const FAILED_PREFIX = "reviewFailedOutbox:";
const MAX_ITEMS = 500;

export async function enqueueReview(submission, storage = chrome.storage.local, now = Date.now()) {
  if (!submission?.clientReviewId || !submission?.cardId || !submission?.payload) {
    throw new Error("Invalid review submission");
  }
  const state = await storage.get(null);
  if (entries(state, OUTBOX_PREFIX).length >= MAX_ITEMS) {
    throw new Error("Review queue is full; reconnect before reviewing more cards");
  }
  const entry = { ...submission, createdAt: now, attempts: 0 };
  await storage.set({ [`${OUTBOX_PREFIX}${submission.clientReviewId}`]: entry });
  return entry;
}

export async function flushReviewOutbox(send, storage = chrome.storage.local) {
  const state = await storage.get(null);
  const queued = entries(state, OUTBOX_PREFIX).sort((a, b) => a.value.createdAt - b.value.createdAt);
  let sent = 0;
  let conflicts = 0;
  const results = [];
  for (const { key, value } of queued) {
    try {
      const result = await send(value.cardId, value.payload);
      await storage.remove(key);
      sent += 1;
      results.push({ cardId: value.cardId, clientReviewId: value.clientReviewId, result });
    } catch (error) {
      const next = { ...value, attempts: value.attempts + 1, lastError: safeMessage(error) };
      if (error?.status === 409) {
        // A stale schedule is an expected multi-client reconciliation path,
        // not a permanently failed mutation. Drop the stale local answer and
        // let the caller refresh the server-authoritative card state.
        await storage.remove(key);
        conflicts += 1;
      } else if (error?.retriable === false) {
        await storage.remove(key);
        await storage.set({ [`${FAILED_PREFIX}${value.clientReviewId}`]: next });
      } else {
        await storage.set({ [key]: next });
      }
    }
  }
  return { sent, conflicts, ...(await finalizeReviewOutboxStatus(storage)), results };
}

export async function getReviewOutboxStatus(storage = chrome.storage.local) {
  const state = await storage.get(null);
  return { pending: entries(state, OUTBOX_PREFIX).length, failed: entries(state, FAILED_PREFIX).length };
}

function entries(state, prefix) {
  return Object.entries(state || {}).filter(([key]) => key.startsWith(prefix)).map(([key, value]) => ({ key, value }));
}

async function finalizeReviewOutboxStatus(storage) {
  const state = await storage.get(null);
  const pending = entries(state, OUTBOX_PREFIX).length;
  const failed = entries(state, FAILED_PREFIX).sort((a, b) => a.value.createdAt - b.value.createdAt);
  if (failed.length > MAX_ITEMS) await storage.remove(failed.slice(0, failed.length - MAX_ITEMS).map((x) => x.key));
  return { pending, failed: Math.min(failed.length, MAX_ITEMS) };
}

function safeMessage(error) {
  return String(error?.message || error || "Unknown error").slice(0, 300);
}
