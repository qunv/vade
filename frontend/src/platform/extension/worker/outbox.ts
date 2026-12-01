// Durable outboxes owned by the worker: captures, plus the legacy review outbox that the removed
// review page left behind (flushed here, never enqueued again). Ported from the outbox parts of
// extension/chrome/service-worker.js.
import type { ApiClient } from "../../../core/api/client";
import { isRecord } from "../../../core/api/errors";
import { sendReview } from "../../../core/api/vade";
import type { ExtensionOutboxStatus } from "../../../core/extension/messages";
import type { StorageArea } from "../../../core/storage-area";
import {
  flushCaptureOutbox,
  getCaptureOutboxStatus,
  type CaptureOutboxStatus,
} from "../../../core/capture/capture-outbox";
import { flushReviewOutbox, getReviewOutboxStatus, type ReviewFlushResult } from "../../../core/study/review-outbox";
import { sameAccount, type ExtensionAccount } from "../auth";

export interface OutboxFlushResult {
  readonly capture: CaptureOutboxStatus & { sent: number };
  readonly review: ReviewFlushResult<unknown>;
}

export interface WorkerOutbox {
  storage(account: ExtensionAccount): StorageArea;
  flushAll(): Promise<OutboxFlushResult>;
  status(): Promise<ExtensionOutboxStatus>;
  updateBadge(counts?: { capture: CaptureOutboxStatus; review: { pending: number; failed: number } }): Promise<void>;
}

const OUTBOX_PREFIX = /^(?:capture(?:Failed)?|review(?:Failed)?)Outbox:/;

export function accountOutboxStorage(local: StorageArea, account: ExtensionAccount): StorageArea {
  const belongsToAccount = (value: unknown) => isRecord(value) && sameAccount(account, value.owner);
  return {
    async get(keys) {
      const values = await local.get(keys);
      return Object.fromEntries(
        Object.entries(values).filter(([key, value]) => OUTBOX_PREFIX.test(key) && belongsToAccount(value)),
      );
    },
    async set(values) {
      const stored = Object.fromEntries(
        Object.entries(values).map(([key, value]) => [
          key,
          { ...(value as object), owner: { baseUrl: account.baseUrl, userId: account.userId } },
        ]),
      );
      await local.set(stored);
    },
    async remove(keys) {
      const values = await local.get(keys);
      await local.remove(Object.keys(values).filter((key) => belongsToAccount(values[key])));
    },
  };
}

export function combineOutboxStatus(
  capture: CaptureOutboxStatus,
  review: { pending: number; failed: number },
): ExtensionOutboxStatus {
  return {
    capture: { pending: capture.pending, failed: capture.failed },
    review: { pending: review.pending, failed: review.failed },
    pending: capture.pending + review.pending,
    failed: capture.failed + review.failed,
  };
}

export function createWorkerOutbox({
  api,
  local,
  currentAccount,
  action,
  onCapturesSent,
}: {
  api: (account: ExtensionAccount) => ApiClient;
  local: StorageArea;
  currentAccount: () => Promise<ExtensionAccount | null>;
  action: Pick<typeof chrome.action, "setBadgeText" | "setBadgeBackgroundColor">;
  /** Runs after a flush that sent captures (the Smart Capture index refresh); its failures never fail the flush. */
  onCapturesSent?: () => Promise<unknown>;
}): WorkerOutbox {
  const empty = { pending: 0, failed: 0 };
  const storage = (account: ExtensionAccount) => accountOutboxStorage(local, account);

  async function status() {
    const account = await currentAccount();
    if (!account) return combineOutboxStatus(empty, empty);
    const area = storage(account);
    const [capture, review] = await Promise.all([getCaptureOutboxStatus(area), getReviewOutboxStatus(area)]);
    return combineOutboxStatus(capture, review);
  }

  async function updateBadge(counts?: { capture: CaptureOutboxStatus; review: { pending: number; failed: number } }) {
    const { pending, failed } = counts ? combineOutboxStatus(counts.capture, counts.review) : await status();
    const count = pending + failed;
    await action.setBadgeText({ text: count ? String(Math.min(count, 99)) : "" });
    if (count) await action.setBadgeBackgroundColor({ color: failed ? "#b42318" : "#b54708" });
  }

  return {
    storage,
    async flushAll() {
      const account = await currentAccount();
      if (!account) {
        await updateBadge();
        return { capture: { ...empty, sent: 0 }, review: { ...empty, sent: 0, conflicts: 0, results: [] } };
      }
      const area = storage(account);
      const client = api(account);
      const capture = await flushCaptureOutbox(
        (payload) => client.request("/v1/vocabulary/captures", { method: "POST", body: JSON.stringify(payload) }),
        area,
      );
      const review = await flushReviewOutbox((cardId, payload) => sendReview(client, cardId, payload), area);
      await updateBadge();
      if (capture.sent > 0) await onCapturesSent?.().catch(() => undefined);
      return { capture, review };
    },
    status,
    updateBadge,
  };
}
