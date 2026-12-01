// Composition of the MV3 service worker: session, API client, outboxes, reminders, capture and
// web handoff. Everything chrome-specific is injected so tests can run with fakes.
import type { FetchLike } from "../../../core/api/http";
import { createWorkerAuth } from "../auth";
import { loadExtensionSettings } from "../settings";
import { EXTENSION_SETTINGS_KEY } from "../../../core/extension/settings";
import { REVIEW_ALARM, REVIEW_NOTIFICATION, REVIEW_SAFETY_ALARM } from "../../../core/study/review";
import { createWorkerApi } from "./api";
import { createContextMenu, createManualCapture, createSelectionCapture, MENU_CAPTURE_SELECTION } from "./capture";
import { createWebOpener } from "./handoff";
import { createI18nProvider } from "./i18n";
import { createWorkerOutbox } from "./outbox";
import { registerClient } from "./registration";
import { createReminders } from "./reminders";
import { createMessageRouter } from "./router";
import { createSmartCapture } from "./smart-capture";
import { createSmartRegistration } from "./smart-registration";

export type WorkerChrome = Pick<
  typeof chrome,
  | "runtime"
  | "storage"
  | "alarms"
  | "notifications"
  | "action"
  | "contextMenus"
  | "scripting"
  | "tabs"
  | "identity"
  | "permissions"
>;

/** Keys written by the vanilla extension's study session, review page and Smart Capture index. */
const LEGACY_SESSION_KEYS = ["activeReviewCard", "notificationReviewCard", "activeStudySession", "lastStudySummary"];
const LEGACY_LOCAL_KEYS = ["smartCaptureIndex"];
const NOTIFICATION_REVIEW_PATH = "/review?source=notification";

export interface WorkerOptions {
  fetchImpl?: FetchLike;
  languages?: () => readonly string[];
}

/** Runs a step whose failure must not stop the others (startup, post-sign-in work). */
async function bestEffort(step: () => Promise<unknown>): Promise<void> {
  try {
    await step();
  } catch {
    // The next alarm or worker start repairs it; the cause is already in the outbox state.
  }
}

export function createWorker(api: WorkerChrome, { fetchImpl, languages }: WorkerOptions = {}) {
  const local = api.storage.local;
  const session = api.storage.session;
  const version = api.runtime.getManifest().version;
  const getSettings = () => loadExtensionSettings(local);
  const getBaseUrl = async () => (await getSettings()).apiBaseUrl;
  const getI18n = createI18nProvider(getSettings, languages);

  // The cleanup hooks reference reminders, which need auth: resolved lazily through this holder.
  const hooks: { signedOut: () => Promise<void>; capturesSent: () => Promise<unknown> } = {
    signedOut: async () => undefined,
    capturesSent: async () => undefined,
  };
  const auth = createWorkerAuth({
    session,
    local,
    getBaseUrl,
    fetchImpl,
    identity: api.identity,
    onSignedOut: () => hooks.signedOut(),
  });
  const client = createWorkerApi({ auth, fetchImpl });
  const currentAccount = auth.readSession;
  const outbox = createWorkerOutbox({
    api: client.forAccount,
    local,
    currentAccount,
    action: api.action,
    onCapturesSent: () => hooks.capturesSent(),
  });
  const reminders = createReminders({
    auth,
    api: client,
    flushOutboxes: outbox.flushAll,
    alarms: api.alarms,
    notifications: api.notifications,
    getI18n,
    iconUrl: api.runtime.getURL("icons/icon128.png"),
  });
  hooks.signedOut = async () => {
    await reminders.clear();
    await session.remove(LEGACY_SESSION_KEYS);
    await local.remove(LEGACY_LOCAL_KEYS);
    await outbox.updateBadge();
  };
  const manualCapture = createManualCapture({
    api: client.forAccount,
    local,
    currentAccount,
    getSettings,
    outbox,
    version,
  });
  const selectionCapture = createSelectionCapture({
    local,
    currentAccount,
    scripting: api.scripting,
    getSettings,
    outbox,
    version,
  });
  const contextMenu = createContextMenu({ contextMenus: api.contextMenus, getI18n });
  const openWeb = createWebOpener({ api: client, auth, getBaseUrl, tabs: api.tabs });
  const smartCapture = createSmartCapture({
    api: client.forAccount,
    currentAccount,
    local,
    getSettings,
    getI18n,
    outbox,
    openWeb,
    version,
  });
  hooks.capturesSent = smartCapture.refreshIndex;
  const smartRegistration = createSmartRegistration({
    scripting: api.scripting,
    permissions: api.permissions,
    tabs: api.tabs,
    getSettings,
  });

  async function finishAuthentication() {
    const account = await currentAccount();
    if (account) await bestEffort(() => registerClient({ api: client.forAccount(account), local, version, account }));
    await bestEffort(outbox.flushAll);
    await bestEffort(smartCapture.refreshIndex);
    await bestEffort(reminders.synchronize);
    return auth.status();
  }

  const route = createMessageRouter({
    api: client,
    extensionId: api.runtime.id,
    extensionUrl: api.runtime.getURL(""),
    handlers: {
      "auth.status": () => auth.status(),
      "auth.signin": async ({ email, password }) => {
        await auth.signIn(email, password);
        return finishAuthentication();
      },
      "auth.signup": async ({ displayName, email, password }) => {
        await auth.signUp(displayName, email, password);
        return {};
      },
      "auth.signout": async () => {
        await auth.signOut();
        return {};
      },
      "auth.sso.providers": () => auth.ssoProviders(),
      "auth.sso.signin": async ({ provider }) => {
        await auth.signInWithSSO(provider);
        return finishAuthentication();
      },
      "capture.senses.preview": ({ text }) => manualCapture.previewSenses(text),
      "capture.manual": ({ capture }) => manualCapture.captureManual(capture),
      "outbox.status": () => outbox.status(),
      "outbox.flush": async () => {
        await outbox.flushAll();
        return outbox.status();
      },
      "web.open": ({ next }) => openWeb(next),
      "smart.lookup": ({ text }) => smartCapture.lookup(text),
      "smart.preview": ({ preview }) => smartCapture.preview(preview),
      "smart.capture": ({ capture }) => smartCapture.capture(capture),
      "smart.open": ({ id }) => smartCapture.open(id),
    },
  });

  async function restrictStorageAccess() {
    try {
      await local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
      await session.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
    } catch {
      // No content script reads storage directly; auth stays in session storage either way.
    }
  }

  /** Shared by onInstalled and onStartup. */
  async function start() {
    await restrictStorageAccess();
    await bestEffort(auth.discardOtherServerSession);
    await bestEffort(contextMenu.sync);
    await bestEffort(smartRegistration.sync);
    await bestEffort(reminders.ensureSafetyAlarm);
    await bestEffort(outbox.flushAll);
    await bestEffort(reminders.synchronize);
  }

  async function openNotificationReview() {
    await bestEffort(() => api.notifications.clear(REVIEW_NOTIFICATION));
    await bestEffort(outbox.flushAll);
    await openWeb(NOTIFICATION_REVIEW_PATH);
  }

  return {
    route,
    restrictStorageAccess,
    onInstalled: start,
    onStartup: start,
    onAlarm(alarm: chrome.alarms.Alarm) {
      if (alarm.name === REVIEW_ALARM || alarm.name === REVIEW_SAFETY_ALARM) {
        return bestEffort(reminders.synchronize);
      }
      return Promise.resolve();
    },
    onNotificationClicked(notificationId: string) {
      if (notificationId !== REVIEW_NOTIFICATION) return Promise.resolve();
      return bestEffort(openNotificationReview);
    },
    onContextMenuClicked(info: chrome.contextMenus.OnClickData, tab?: chrome.tabs.Tab) {
      if (info.menuItemId !== MENU_CAPTURE_SELECTION || !info.selectionText) return Promise.resolve();
      return bestEffort(() => selectionCapture(info, tab));
    },
    onStorageChanged(changes: Record<string, unknown>, area: string) {
      if (area !== "local" || !(EXTENSION_SETTINGS_KEY in changes)) return Promise.resolve();
      // Settings drive the context menu and, through smartCaptureEnabled and the granted permissions, the content script.
      return Promise.all([
        bestEffort(auth.discardOtherServerSession),
        bestEffort(contextMenu.sync),
        bestEffort(smartRegistration.sync),
      ]).then(() => undefined);
    },
    onTabActivated({ tabId }: { tabId: number }) {
      return bestEffort(() => smartRegistration.injectIfEnabled(tabId));
    },
  };
}

export type Worker = ReturnType<typeof createWorker>;
