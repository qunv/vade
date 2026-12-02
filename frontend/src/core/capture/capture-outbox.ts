// Port of extension/chrome/lib/outbox.js. A capture is stored before it is
// sent; `client_capture_id` makes resends idempotent on the server.
import type { StorageArea } from "../storage-area";
import type { CapturePayload } from "./capture";

const OUTBOX_PREFIX = "captureOutbox:";
const FAILED_PREFIX = "captureFailedOutbox:";
export const MAX_OUTBOX_ITEMS = 500;

export interface CaptureOutboxEntry {
  readonly id: string;
  readonly payload: CapturePayload;
  readonly createdAt: number;
  readonly attempts: number;
  readonly lastError?: string;
}

export interface CaptureOutboxStatus {
  pending: number;
  failed: number;
}

export class CaptureQueueFullError extends Error {
  constructor() {
    super("Capture queue is full; reconnect before saving more vocabulary");
    this.name = "CaptureQueueFullError";
  }
}

export async function enqueueCapture(payload: CapturePayload, storage: StorageArea, now = Date.now()) {
  const state = await storage.get(null);
  if (entries(state, OUTBOX_PREFIX).length >= MAX_OUTBOX_ITEMS) throw new CaptureQueueFullError();
  const entry: CaptureOutboxEntry = { id: payload.client_capture_id, payload, createdAt: now, attempts: 0 };
  await storage.set({ [OUTBOX_PREFIX + entry.id]: entry });
  return entry;
}

export async function flushCaptureOutbox(
  send: (payload: CapturePayload) => Promise<unknown>,
  storage: StorageArea,
): Promise<CaptureOutboxStatus & { sent: number }> {
  const state = await storage.get(null);
  const queued = entries(state, OUTBOX_PREFIX).sort((a, b) => a.value.createdAt - b.value.createdAt);
  let sent = 0;
  for (const { key, value: entry } of queued) {
    try {
      await send(entry.payload);
      await storage.remove(key);
      sent += 1;
    } catch (error) {
      const next: CaptureOutboxEntry = { ...entry, attempts: entry.attempts + 1, lastError: safeMessage(error) };
      if (isRecord(error) && error.retriable === false) {
        await storage.set({ [FAILED_PREFIX + entry.id]: next });
        await storage.remove(key);
      } else {
        await storage.set({ [key]: next });
      }
    }
  }
  return { sent, ...(await finalizeStatus(storage)) };
}

/** Where one capture ended up after a flush. */
export async function captureState(id: string, storage: StorageArea): Promise<"pending" | "failed" | "sent"> {
  const state = await storage.get([OUTBOX_PREFIX + id, FAILED_PREFIX + id]);
  if (OUTBOX_PREFIX + id in state) return "pending";
  if (FAILED_PREFIX + id in state) return "failed";
  return "sent";
}

export async function getCaptureOutboxEntries(storage: StorageArea) {
  const state = await storage.get(null);
  return {
    pending: entries(state, OUTBOX_PREFIX).map(({ value }) => value.payload),
    failed: entries(state, FAILED_PREFIX).map(({ value }) => value.payload),
  };
}

export async function getCaptureOutboxStatus(storage: StorageArea): Promise<CaptureOutboxStatus> {
  const state = await storage.get(null);
  return { pending: entries(state, OUTBOX_PREFIX).length, failed: entries(state, FAILED_PREFIX).length };
}

function entries(state: Record<string, unknown>, prefix: string) {
  return Object.entries(state)
    .filter(([key]) => key.startsWith(prefix))
    .map(([key, value]) => ({ key, value: value as CaptureOutboxEntry }));
}

async function finalizeStatus(storage: StorageArea): Promise<CaptureOutboxStatus> {
  const state = await storage.get(null);
  const pending = entries(state, OUTBOX_PREFIX).length;
  const failed = entries(state, FAILED_PREFIX).sort((a, b) => a.value.createdAt - b.value.createdAt);
  const excess = failed.length - MAX_OUTBOX_ITEMS;
  if (excess > 0) await storage.remove(failed.slice(0, excess).map((entry) => entry.key));
  return { pending, failed: Math.min(failed.length, MAX_OUTBOX_ITEMS) };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function safeMessage(error: unknown): string {
  if (!error) return "Unknown error";
  return (error instanceof Error ? error.message : String(error)).slice(0, 300);
}
