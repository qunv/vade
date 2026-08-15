import { MAX_OUTBOX_ITEMS } from "./constants.js";

const OUTBOX_PREFIX = "captureOutbox:";
const FAILED_PREFIX = "captureFailedOutbox:";

export async function enqueueCapture(payload, storage = chrome.storage.local, now = Date.now()) {
  const state = await storage.get(null);
  const pendingCount = entriesWithPrefix(state, OUTBOX_PREFIX).length;
  if (pendingCount >= MAX_OUTBOX_ITEMS) {
    throw new Error("Capture queue is full; reconnect before saving more vocabulary");
  }
  const entry = { id: payload.client_capture_id, payload, createdAt: now, attempts: 0 };
  await storage.set({ [outboxKey(entry.id)]: entry });
  return entry;
}

export async function flushCaptureOutbox(send, storage = chrome.storage.local) {
  const state = await storage.get(null);
  const queued = entriesWithPrefix(state, OUTBOX_PREFIX).sort((a, b) => a.value.createdAt - b.value.createdAt);
  let sent = 0;

  for (const { key, value: entry } of queued) {
    try {
      await send(entry.payload);
      await storage.remove(key);
      sent += 1;
    } catch (error) {
      const next = { ...entry, attempts: entry.attempts + 1, lastError: safeErrorMessage(error) };
      if (error?.retriable === false) {
        await storage.remove(key);
        await storage.set({ [failedKey(entry.id)]: next });
      } else {
        await storage.set({ [key]: next });
      }
    }
  }

  const status = await finalizeOutboxStatus(storage);
  return { sent, ...status };
}

export async function getOutboxStatus(storage = chrome.storage.local) {
  const state = await storage.get(null);
  return {
    pending: entriesWithPrefix(state, OUTBOX_PREFIX).length,
    failed: entriesWithPrefix(state, FAILED_PREFIX).length
  };
}

function entriesWithPrefix(state, prefix) {
  return Object.entries(state || {})
    .filter(([key]) => key.startsWith(prefix))
    .map(([key, value]) => ({ key, value }));
}

async function finalizeOutboxStatus(storage) {
  const state = await storage.get(null);
  const pending = entriesWithPrefix(state, OUTBOX_PREFIX).length;
  const failed = entriesWithPrefix(state, FAILED_PREFIX).sort((a, b) => a.value.createdAt - b.value.createdAt);
  const excess = failed.length - MAX_OUTBOX_ITEMS;
  if (excess > 0) await storage.remove(failed.slice(0, excess).map((entry) => entry.key));
  return { pending, failed: Math.min(failed.length, MAX_OUTBOX_ITEMS) };
}

function outboxKey(id) { return `${OUTBOX_PREFIX}${id}`; }
function failedKey(id) { return `${FAILED_PREFIX}${id}`; }

function safeErrorMessage(error) {
  if (!error) return "Unknown error";
  return String(error.message || error).slice(0, 300);
}
