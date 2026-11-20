// Durable outboxes owned by the worker: captures, plus the legacy review outbox that the removed
// review page left behind (flushed here, never enqueued again). Ported from the outbox parts of
// extension/chrome/service-worker.js.
import type { ApiClient } from "../../../core/api/client";
import { sendReview } from "../../../core/api/vade";
import type { ExtensionOutboxStatus } from "../../../core/extension/messages";
import type { StorageArea } from "../../../core/storage-area";
import {
  flushCaptureOutbox,
  getCaptureOutboxStatus,
  type CaptureOutboxStatus,
} from "../../../core/capture/capture-outbox";
import { flushReviewOutbox, getReviewOutboxStatus, type ReviewFlushResult } from "../../../core/study/review-outbox";

export interface OutboxFlushResult {
  readonly capture: CaptureOutboxStatus & { sent: number };
  readonly review: ReviewFlushResult<unknown>;
}

export interface WorkerOutbox {
  flushAll(): Promise<OutboxFlushResult>;
  status(): Promise<ExtensionOutboxStatus>;
  updateBadge(counts?: { capture: CaptureOutboxStatus; review: { pending: number; failed: number } }): Promise<void>;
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
  action,
  onCapturesSent,
}: {
  api: ApiClient;
  local: StorageArea;
  action: Pick<typeof chrome.action, "setBadgeText" | "setBadgeBackgroundColor">;
  /** Runs after a flush that sent captures (the Smart Capture index refresh); its failures never fail the flush. */
  onCapturesSent?: () => Promise<unknown>;
}): WorkerOutbox {
  async function updateBadge(counts?: { capture: CaptureOutboxStatus; review: { pending: number; failed: number } }) {
    const capture = counts?.capture ?? (await getCaptureOutboxStatus(local));
    const review = counts?.review ?? (await getReviewOutboxStatus(local));
    const { pending, failed } = combineOutboxStatus(capture, review);
    const count = pending + failed;
    await action.setBadgeText({ text: count ? String(Math.min(count, 99)) : "" });
    if (count) await action.setBadgeBackgroundColor({ color: failed ? "#b42318" : "#b54708" });
  }

  return {
    async flushAll() {
      const capture = await flushCaptureOutbox(
        (payload) => api.request("/v1/vocabulary/captures", { method: "POST", body: JSON.stringify(payload) }),
        local,
      );
      const review = await flushReviewOutbox((cardId, payload) => sendReview(api, cardId, payload), local);
      await updateBadge({ capture, review });
      if (capture.sent > 0) await onCapturesSent?.().catch(() => undefined);
      return { capture, review };
    },
    async status() {
      const [capture, review] = await Promise.all([getCaptureOutboxStatus(local), getReviewOutboxStatus(local)]);
      return combineOutboxStatus(capture, review);
    },
    updateBadge,
  };
}
