import { describe, expect, it, vi } from "vitest";
import { createApiClient } from "../../../core/api/client";
import type { AuthSession } from "../../../core/auth/types";
import { createI18n } from "../../../core/i18n/i18n";
import { REVIEW_ALARM, REVIEW_NOTIFICATION, REVIEW_SAFETY_ALARM } from "../../../core/study/review";
import type { OutboxFlushResult } from "./outbox";
import { createReminders } from "./reminders";
import { API, fakeChrome, fakeFetch, ok } from "./testing";

const NOW = Date.parse("2026-01-01T00:00:00Z");
const auth = { getAccessToken: () => "token", refresh: async () => false } as unknown as AuthSession;

function setup({
  authenticated = true,
  due = [] as unknown[],
  nextDue = null as unknown,
  reviewPending = 0,
}: { authenticated?: boolean; due?: unknown[]; nextDue?: unknown; reviewPending?: number } = {}) {
  const fake = fakeChrome();
  const { fetchImpl, calls } = fakeFetch((url) => (url.includes("/reviews/due") ? ok({ items: due }) : ok(nextDue)));
  const api = createApiClient({ baseUrl: API, auth, fetchImpl });
  const flushOutboxes = vi.fn(async () => ({ review: { pending: reviewPending } }) as unknown as OutboxFlushResult);
  const reminders = createReminders({
    auth: { status: async () => ({ authenticated, user: null }) },
    api,
    flushOutboxes,
    alarms: fake.api.alarms as never,
    notifications: fake.api.notifications as never,
    getI18n: async () => createI18n("en"),
    iconUrl: "chrome-extension://x/icons/icon128.png",
    now: () => NOW,
  });
  return { fake, calls, reminders, flushOutboxes };
}

describe("review reminders", () => {
  it("notifies once when a review is due and stops the alarm", async () => {
    const { fake, reminders, calls } = setup({ due: [{ card_id: "c1" }] });
    fake.alarmsStore.set(REVIEW_ALARM, {});
    expect(await reminders.synchronize()).toEqual({ authenticated: true, due: true, cardId: "c1" });
    expect(fake.api.alarms.clear).toHaveBeenCalledWith(REVIEW_ALARM);
    expect(fake.api.notifications.create).toHaveBeenCalledWith(
      REVIEW_NOTIFICATION,
      expect.objectContaining({
        type: "basic",
        title: "Vade review is ready",
        iconUrl: "chrome-extension://x/icons/icon128.png",
      }),
    );
    expect(calls[0]?.path).toBe("/v1/reviews/due?limit=1");
    await reminders.synchronize();
    expect(fake.api.notifications.create).toHaveBeenCalledTimes(1);
  });

  it("schedules an alarm at the server's notify time when nothing is due", async () => {
    const notifyAt = new Date(NOW + 3_600_000).toISOString();
    const { fake, reminders } = setup({ nextDue: { notifications_enabled: true, notify_at: notifyAt } });
    expect(await reminders.synchronize()).toEqual({ authenticated: true, due: false });
    expect(fake.api.notifications.clear).toHaveBeenCalledWith(REVIEW_NOTIFICATION);
    expect(fake.api.alarms.create).toHaveBeenCalledWith(REVIEW_ALARM, { when: NOW + 3_600_000 });
  });

  it("creates no alarm when reminders are disabled and never schedules in the past", async () => {
    const off = setup({ nextDue: { notifications_enabled: false, notify_at: new Date(NOW).toISOString() } });
    await off.reminders.synchronize();
    expect(off.fake.api.alarms.create).not.toHaveBeenCalled();
    const past = setup({ nextDue: { notifications_enabled: true, notify_at: "2020-01-01T00:00:00Z" } });
    await past.reminders.scheduleNext();
    expect(past.fake.api.alarms.create).toHaveBeenCalledWith(REVIEW_ALARM, { when: NOW + 1000 });
  });

  it("sends no notification while a review answer is still queued", async () => {
    const { fake, reminders, calls } = setup({ due: [{ card_id: "c1" }], reviewPending: 1 });
    expect(await reminders.synchronize()).toEqual({ authenticated: true, pendingReview: true });
    expect(calls).toHaveLength(0);
    expect(fake.api.notifications.create).not.toHaveBeenCalled();
    expect(fake.api.notifications.clear).toHaveBeenCalledWith(REVIEW_NOTIFICATION);
  });

  it("clears the alarm and notification when signed out, without any request", async () => {
    const { fake, reminders, calls, flushOutboxes } = setup({ authenticated: false });
    expect(await reminders.synchronize()).toEqual({ authenticated: false });
    expect(fake.api.alarms.clear).toHaveBeenCalledWith(REVIEW_ALARM);
    expect(fake.api.notifications.clear).toHaveBeenCalledWith(REVIEW_NOTIFICATION);
    expect(calls).toHaveLength(0);
    expect(flushOutboxes).not.toHaveBeenCalled();
  });

  it("creates the periodic safety alarm only once", async () => {
    const { fake, reminders } = setup();
    await reminders.ensureSafetyAlarm();
    await reminders.ensureSafetyAlarm();
    expect(fake.api.alarms.create).toHaveBeenCalledTimes(1);
    expect(fake.api.alarms.create).toHaveBeenCalledWith(REVIEW_SAFETY_ALARM, { periodInMinutes: 15 });
  });
});
