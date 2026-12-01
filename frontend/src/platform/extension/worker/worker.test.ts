import { describe, expect, it, vi } from "vitest";
import { REVIEW_ALARM, REVIEW_NOTIFICATION, REVIEW_SAFETY_ALARM } from "../../../core/study/review";
import { registerServiceWorker } from "./register";
import { createWorker } from "./worker";
import { smartIndexStorage } from "./smart-capture";
import {
  ACCOUNT,
  API,
  baseSettings,
  EXTENSION_ID,
  EXTENSION_URL,
  fakeChrome,
  fakeFetch,
  json,
  ok,
  seedSession,
  USER,
} from "./testing";

const page = { id: EXTENSION_ID, url: `${EXTENSION_URL}popup.html` } as chrome.runtime.MessageSender;

async function setup(handler: Parameters<typeof fakeFetch>[0]) {
  const fake = fakeChrome();
  await fake.local.set({ settings: baseSettings });
  const { fetchImpl, calls } = fakeFetch(handler);
  const worker = createWorker(fake.chrome, { fetchImpl, languages: () => ["en-US"] });
  return { fake, calls, worker };
}

const route = (worker: Awaited<ReturnType<typeof setup>>["worker"], type: string, payload: object = {}) =>
  worker.route({ type, payload }, page);

describe("service worker", () => {
  it("signs in, registers the client, flushes outboxes and syncs reminders", async () => {
    const { fake, calls, worker } = await setup((url) => {
      if (url.endsWith("/v1/auth/signin")) return ok({ access_token: "a", refresh_token: "r", user: USER });
      if (url.endsWith("/v1/clients/register")) return ok({ id: "client-9" });
      if (url.includes("/reviews/due")) return ok({ items: [] });
      return ok(null);
    });
    const reply = await route(worker, "auth.signin", { email: "a@example.com", password: "pw" });
    expect(reply).toEqual({
      ok: true,
      data: { authenticated: true, user: { id: "u1", email: "a@example.com", displayName: "Ann" } },
    });
    expect(calls.map((call) => call.path)).toEqual([
      "/v1/auth/signin",
      "/v1/clients/register",
      "/v1/vocabulary?limit=100",
      "/v1/reviews/due?limit=1",
      "/v1/reviews/next-due",
    ]);
    expect(calls[1]?.headers.get("Authorization")).toBe("Bearer a");
    expect(JSON.parse(String(calls[1]?.init.body))).toMatchObject({
      client_type: "CHROME_EXTENSION",
      notifications_enabled: true,
      metadata: { extension_version: "9.9.9" },
    });
    const local = await fake.local.get(null);
    expect(local.installationId).toBe("client-9");
    expect(JSON.stringify(local)).not.toContain("refresh");
    expect((await fake.session.get("auth.refresh"))["auth.refresh"]).toBe("r");
  });

  it("builds the Smart Capture index from the vocabulary list after sign-in", async () => {
    const { fake, worker } = await setup((url) => {
      if (url.endsWith("/v1/auth/signin")) return ok({ access_token: "a", refresh_token: "r", user: USER });
      if (url.includes("/v1/vocabulary?")) {
        return ok({
          items: [{ id: "v1", display_text: "Resilient", source_language: "en", translation_language: "vi" }],
        });
      }
      return ok({ items: [] });
    });
    await route(worker, "auth.signin", { email: "a@example.com", password: "pw" });
    expect((await smartIndexStorage(fake.local, ACCOUNT).get("smartCaptureIndex")).smartCaptureIndex).toMatchObject([
      { normalized: "resilient", id: "v1" },
    ]);
  });

  it("still signs in when client registration fails", async () => {
    const { worker } = await setup((url) => {
      if (url.endsWith("/v1/auth/signin")) return ok({ access_token: "a", refresh_token: "r", user: USER });
      if (url.endsWith("/v1/clients/register")) return json(500, {});
      return ok({ items: [] });
    });
    expect(await route(worker, "auth.signin", { email: "a@example.com", password: "pw" })).toMatchObject({
      ok: true,
      data: { authenticated: true },
    });
  });

  it("sign-out clears the session, alarms, notification and legacy review/smart-capture state", async () => {
    const { fake, worker } = await setup(() => ok({}));
    await seedSession(fake);
    await fake.session.set({
      activeReviewCard: {},
      notificationReviewCard: {},
      activeStudySession: {},
      lastStudySummary: {},
    });
    await fake.local.set({ smartCaptureIndex: [{}], "captureOutbox:c1": { id: "c1" } });
    expect(await route(worker, "auth.signout")).toEqual({ ok: true, data: {} });
    expect(await fake.session.get(null)).toEqual({});
    const local = await fake.local.get(null);
    expect(local.smartCaptureIndex).toBeUndefined();
    expect(local["captureOutbox:c1"]).toBeDefined();
    expect(fake.api.alarms.clear).toHaveBeenCalledWith(REVIEW_ALARM);
    expect(fake.api.notifications.clear).toHaveBeenCalledWith(REVIEW_NOTIFICATION);
  });

  it("answers outbox.flush with the combined status and flushes owned review entries", async () => {
    const { fake, calls, worker } = await setup(() => ok({}));
    await seedSession(fake);
    await fake.local.set({
      "reviewOutbox:r1": {
        owner: ACCOUNT,
        clientReviewId: "r1",
        cardId: "card-1",
        payload: { rating: 3 },
        createdAt: 1,
        attempts: 0,
      },
    });
    expect(await route(worker, "outbox.flush")).toEqual({
      ok: true,
      data: { capture: { pending: 0, failed: 0 }, review: { pending: 0, failed: 0 }, pending: 0, failed: 0 },
    });
    expect(calls.map((call) => call.path)).toEqual(["/v1/reviews/card-1/answer"]);
  });

  it("does not refresh or send protected requests with credentials from the previous API URL", async () => {
    const { fake, calls, worker } = await setup(() => ok({}));
    await seedSession(fake);
    await fake.local.set({ settings: { ...baseSettings, apiBaseUrl: "https://other.example" } });
    expect(await route(worker, "api.request", { path: "/v1/library", method: "GET" })).toMatchObject({ ok: false });
    await worker.onStorageChanged({ settings: {} }, "local");
    expect(await fake.session.get(null)).toEqual({});
    expect(calls).toHaveLength(0);
  });

  it("does not retry a pending capture with a different account's session", async () => {
    let entered: () => void = () => undefined;
    const captureStarted = new Promise<void>((resolve) => {
      entered = resolve;
    });
    let release: () => void = () => undefined;
    const allowFailure = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { fake, calls, worker } = await setup(async (url) => {
      if (url.endsWith("/v1/auth/signin")) {
        return ok({
          access_token: "account-2-access",
          refresh_token: "account-2-refresh",
          user: { ...USER, id: "u2" },
        });
      }
      if (url.endsWith("/v1/vocabulary/captures")) {
        entered();
        await allowFailure;
        return json(401, {});
      }
      return ok({ items: [] });
    });
    await seedSession(fake);
    const pending = route(worker, "capture.manual", { capture: { text: "pending note" } });
    await captureStarted;
    try {
      const next = await route(worker, "auth.signin", { email: "b@example.com", password: "pw" });
      expect(next).toMatchObject({ data: { user: { id: "u2" } } });
    } finally {
      release();
    }
    await expect(pending).resolves.toMatchObject({ ok: true, data: { outcome: "pending" } });
    expect(
      calls.filter((call) => call.path === "/v1/vocabulary/captures").map((call) => call.headers.get("Authorization")),
    ).toEqual(["Bearer access-1"]);
    expect(calls.some((call) => call.path === "/v1/auth/refresh")).toBe(false);
    expect(await route(worker, "outbox.status")).toMatchObject({ data: { pending: 0 } });
  });

  it("a notification click clears it, flushes and opens /review through a handoff", async () => {
    const { fake, calls, worker } = await setup((url) =>
      url.endsWith("/handoff") ? ok({ code: "c0de", handoff_url: `${API}/auth/handoff` }) : ok({}),
    );
    await seedSession(fake);
    await worker.onNotificationClicked(REVIEW_NOTIFICATION);
    expect(fake.api.notifications.clear).toHaveBeenCalledWith(REVIEW_NOTIFICATION);
    expect(fake.api.tabs.create).toHaveBeenCalledWith({
      url: `${API}/auth/handoff#code=c0de&next=%2Freview%3Fsource%3Dnotification`,
    });
    expect(calls.at(-1)?.path).toBe("/v1/auth/web/handoff");
    await worker.onNotificationClicked("someone-else");
    expect(fake.api.tabs.create).toHaveBeenCalledTimes(1);
  });

  it("opens the plain web URL on notification click when signed out", async () => {
    const { fake, worker } = await setup(() => ok({}));
    await worker.onNotificationClicked(REVIEW_NOTIFICATION);
    expect(fake.api.tabs.create).toHaveBeenCalledWith({ url: `${API}/review?source=notification` });
  });

  it("start-up restricts storage, builds the menu, arms the safety alarm and syncs", async () => {
    const { fake, worker } = await setup(() => ok({ items: [] }));
    await worker.onInstalled();
    expect(fake.api.storage.local.setAccessLevel).toHaveBeenCalledWith({ accessLevel: "TRUSTED_CONTEXTS" });
    expect(fake.api.storage.session.setAccessLevel).toHaveBeenCalledWith({ accessLevel: "TRUSTED_CONTEXTS" });
    expect(fake.api.contextMenus.create).toHaveBeenCalledTimes(1);
    expect(fake.api.alarms.create).toHaveBeenCalledWith(REVIEW_SAFETY_ALARM, { periodInMinutes: 15 });
    expect(fake.api.alarms.clear).toHaveBeenCalledWith(REVIEW_ALARM);
  });

  it("start-up survives a failing step", async () => {
    const { fake, worker } = await setup(() => ok({}));
    fake.api.contextMenus.removeAll.mockRejectedValueOnce(new Error("boom"));
    await expect(worker.onStartup()).resolves.toBeUndefined();
    expect(fake.api.alarms.create).toHaveBeenCalledWith(REVIEW_SAFETY_ALARM, { periodInMinutes: 15 });
  });

  it("rebuilds the context menu only when the local settings change", async () => {
    const { fake, worker } = await setup(() => ok({}));
    await worker.onStorageChanged({ settings: {} }, "session");
    await worker.onStorageChanged({ other: {} }, "local");
    expect(fake.api.contextMenus.create).not.toHaveBeenCalled();
    await worker.onStorageChanged({ settings: {} }, "local");
    expect(fake.api.contextMenus.create).toHaveBeenCalledTimes(1);
  });

  it("reconciles the Smart Capture registration on start-up and on settings changes only", async () => {
    const { fake, worker } = await setup(() => ok({}));
    await worker.onStartup();
    expect(fake.api.scripting.unregisterContentScripts).toHaveBeenCalledTimes(1);
    await worker.onStorageChanged({ other: {} }, "local");
    await worker.onStorageChanged({ settings: {} }, "session");
    expect(fake.api.scripting.unregisterContentScripts).toHaveBeenCalledTimes(1);
    await fake.local.set({ settings: { ...baseSettings, smartCaptureEnabled: true } });
    fake.api.permissions.contains.mockResolvedValue(true);
    await worker.onStorageChanged({ settings: {} }, "local");
    expect(fake.api.scripting.unregisterContentScripts).toHaveBeenCalledTimes(2);
    expect(fake.api.scripting.registerContentScripts).toHaveBeenCalledTimes(1);
  });

  it("injects into an activated tab only when Smart Capture is enabled", async () => {
    const { fake, worker } = await setup(() => ok({}));
    await worker.onTabActivated({ tabId: 5 });
    expect(fake.api.scripting.executeScript).not.toHaveBeenCalled();
    await fake.local.set({ settings: { ...baseSettings, smartCaptureEnabled: true } });
    await worker.onTabActivated({ tabId: 5 });
    expect(fake.api.scripting.executeScript).toHaveBeenCalledWith({
      target: { tabId: 5 },
      files: ["smart-capture.js"],
    });
  });

  it("syncs reminders from the review and safety alarms only", async () => {
    const { calls, worker } = await setup(() => ok({}));
    await worker.onAlarm({ name: "unrelated", scheduledTime: 0, persistAcrossSessions: false });
    expect(calls).toHaveLength(0);
    await worker.onAlarm({ name: REVIEW_ALARM, scheduledTime: 0, persistAcrossSessions: false });
    await worker.onAlarm({ name: REVIEW_SAFETY_ALARM, scheduledTime: 0, persistAcrossSessions: false });
  });

  it("answers web.open for an extension page", async () => {
    const { fake, worker } = await setup(() => ok({}));
    expect(await route(worker, "web.open", { next: "https://evil.example" })).toEqual({
      ok: true,
      data: { url: `${API}/home`, handoff: false },
    });
    expect(fake.api.tabs.create).toHaveBeenCalledTimes(1);
  });
});

describe("registerServiceWorker", () => {
  it("adds every listener synchronously and answers messages asynchronously", async () => {
    const fake = fakeChrome();
    const event = () => ({ addListener: vi.fn() });
    const events = {
      onInstalled: event(),
      onStartup: event(),
      onMessage: event(),
      onAlarm: event(),
      onClicked: event(),
      onContextMenuClicked: event(),
      onChanged: event(),
      onActivated: event(),
    };
    const api = {
      ...fake.api,
      runtime: {
        ...fake.api.runtime,
        onInstalled: events.onInstalled,
        onStartup: events.onStartup,
        onMessage: events.onMessage,
      },
      alarms: { ...fake.api.alarms, onAlarm: events.onAlarm },
      notifications: { ...fake.api.notifications, onClicked: events.onClicked },
      contextMenus: { ...fake.api.contextMenus, onClicked: events.onContextMenuClicked },
      storage: { ...fake.api.storage, onChanged: events.onChanged },
      tabs: { ...fake.api.tabs, onActivated: events.onActivated },
    };
    registerServiceWorker(api as never);
    for (const [name, value] of Object.entries(events)) {
      expect(value.addListener, name).toHaveBeenCalledTimes(1);
    }
    const listener = events.onMessage.addListener.mock.calls[0]?.[0] as (
      message: unknown,
      sender: chrome.runtime.MessageSender,
      respond: (reply: unknown) => void,
    ) => boolean;
    const respond = vi.fn();
    expect(listener({ type: "nope", payload: {} }, page, respond)).toBe(true);
    await vi.waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
    expect(respond.mock.calls[0]?.[0]).toMatchObject({ ok: false });
  });
});
