// Review reminders, ported from synchronizeReviews/scheduleNextReview/ensureSafetyAlarm in
// extension/chrome/service-worker.js. The notification only opens the web app, so no card is cached.
import type { ApiClient } from "../../../core/api/client";
import { getDueReviews } from "../../../core/api/vade";
import type { I18n } from "../../../core/i18n/types";
import {
  notificationOptions,
  REVIEW_ALARM,
  REVIEW_NOTIFICATION,
  REVIEW_SAFETY_ALARM,
  REVIEW_SAFETY_PERIOD_MINUTES,
  selectReviewAlarmTime,
  type NextDue,
} from "../../../core/study/review";
import type { WorkerAuth } from "../auth";
import type { OutboxFlushResult } from "./outbox";

export type ReminderSyncResult =
  | { authenticated: false }
  | { authenticated: true; pendingReview: true }
  | { authenticated: true; due: boolean; cardId?: string };

export interface Reminders {
  synchronize(): Promise<ReminderSyncResult>;
  scheduleNext(): Promise<{ when: number | null }>;
  ensureSafetyAlarm(): Promise<void>;
  /** Drops the alarm and any visible notification (sign-out, pending answers). */
  clear(): Promise<void>;
}

export function createReminders({
  auth,
  api,
  flushOutboxes,
  alarms,
  notifications,
  getI18n,
  iconUrl,
  now = () => Date.now(),
}: {
  auth: Pick<WorkerAuth, "status">;
  api: ApiClient;
  flushOutboxes: () => Promise<OutboxFlushResult>;
  alarms: Pick<typeof chrome.alarms, "clear" | "create" | "get">;
  notifications: Pick<typeof chrome.notifications, "clear" | "create" | "getAll">;
  getI18n: () => Promise<I18n>;
  iconUrl: string;
  now?: () => number;
}): Reminders {
  async function clear() {
    await alarms.clear(REVIEW_ALARM);
    await notifications.clear(REVIEW_NOTIFICATION);
  }

  async function scheduleNext() {
    const nextDue = await api.request<NextDue | null>("/v1/reviews/next-due");
    const when = selectReviewAlarmTime(nextDue, now());
    await alarms.clear(REVIEW_ALARM);
    if (when !== null) await alarms.create(REVIEW_ALARM, { when });
    return { when };
  }

  return {
    clear,
    scheduleNext,
    async ensureSafetyAlarm() {
      if (!(await alarms.get(REVIEW_SAFETY_ALARM))) {
        await alarms.create(REVIEW_SAFETY_ALARM, { periodInMinutes: REVIEW_SAFETY_PERIOD_MINUTES });
      }
    },
    async synchronize() {
      if (!(await auth.status()).authenticated) {
        await clear();
        return { authenticated: false };
      }
      const outbox = await flushOutboxes();
      if (outbox.review.pending > 0) {
        // Unsent answers mean the server's due list is stale: do not nag about cards already reviewed.
        await clear();
        return { authenticated: true, pendingReview: true };
      }
      const due = await getDueReviews(api, 1);
      const first = due[0];
      if (first) {
        await alarms.clear(REVIEW_ALARM);
        const visible = await notifications.getAll();
        if (!visible[REVIEW_NOTIFICATION]) {
          await notifications.create(REVIEW_NOTIFICATION, notificationOptions(await getI18n(), iconUrl));
        }
        return { authenticated: true, due: true, cardId: first.card_id };
      }
      await notifications.clear(REVIEW_NOTIFICATION);
      await scheduleNext();
      return { authenticated: true, due: false };
    },
  };
}
