import { ApiError } from "../../core/api/errors";
import type { ApiClient } from "../../core/api/client";
import type { AuthSession, AuthState, AuthUser, SSOProvider } from "../../core/auth/types";
import type { ExtensionAuthStatus } from "../../core/extension/messages";
import type { Platform } from "../../core/ports";
import type { PopupHost } from "../../ui/popup/host";
import { sendExtensionMessage, type MessageRuntime } from "./messaging";
import type { ExtensionSettingsStore } from "./settings";

export interface PopupRuntime extends MessageRuntime {
  getManifest(): { version: string };
  reload(): void;
}

export interface PopupPlatformOptions {
  settings: ExtensionSettingsStore;
  runtime?: PopupRuntime;
  permissions?: { request(request: { origins: string[] }): Promise<boolean> };
  closeWindow?: () => void;
  browserLocales?: readonly string[];
}

/**
 * Platform for the popup. The popup never holds a token: the service worker owns
 * the session, so every AuthSession and ApiClient call is a message to it.
 */
export function createPopupPlatform({
  settings,
  runtime = chrome.runtime,
  permissions = chrome.permissions,
  closeWindow = () => window.close(),
  browserLocales = navigator.languages,
}: PopupPlatformOptions): { platform: Platform; host: PopupHost } {
  let updateRequired = false;
  const updateListeners = new Set<() => void>();
  const markUpdateRequired = () => {
    if (updateRequired) return;
    updateRequired = true;
    for (const listener of updateListeners) listener();
  };
  const send: PopupHost["send"] = (type, payload) =>
    sendExtensionMessage(type, payload, { runtime, onUpdateRequired: markUpdateRequired });

  let state: AuthState = { status: "loading" };
  const authListeners = new Set<(state: AuthState) => void>();
  const setState = (next: AuthState) => {
    state = next;
    for (const listener of authListeners) listener(state);
  };
  const applyStatus = (status: ExtensionAuthStatus): AuthUser => {
    if (!status.authenticated || !status.user) {
      setState({ status: "signedOut" });
      throw new ApiError({ code: "CLIENT_AUTH_INVALID_RESPONSE" });
    }
    setState({ status: "signedIn", user: status.user });
    return status.user;
  };
  const rejectInPopup = () => Promise.reject(new Error("Not available in the extension popup"));

  const auth: AuthSession = {
    getState: () => state,
    subscribe(listener) {
      authListeners.add(listener);
      return () => authListeners.delete(listener);
    },
    getAccessToken: () => null,
    async restore() {
      try {
        const status = await send("auth.status", {});
        setState(
          status.authenticated && status.user ? { status: "signedIn", user: status.user } : { status: "signedOut" },
        );
      } catch {
        setState({ status: "unavailable" });
      }
      return state;
    },
    refresh: () => Promise.resolve(false),
    async signIn(email, password) {
      return applyStatus(await send("auth.signin", { email, password }));
    },
    async signUp(displayName, email, password) {
      await send("auth.signup", { displayName, email, password });
    },
    async signOut() {
      await send("auth.signout", {});
      setState({ status: "signedOut" });
    },
    ssoProviders: () => send("auth.sso.providers", {}),
    async startSSO(provider: SSOProvider) {
      applyStatus(await send("auth.sso.signin", { provider }));
    },
    exchangeSSOCode: rejectInPopup,
    exchangeHandoffCode: rejectInPopup,
  };

  const api: ApiClient = {
    async request<T>(path: string, init: RequestInit = {}) {
      const body = typeof init.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
      return (await send("api.request", { path, method: init.method ?? "GET", body })) as T;
    },
  };

  const platform: Platform = {
    kind: "extension",
    version: runtime.getManifest().version,
    auth,
    api,
    settings,
    studyStorage() {
      throw new Error("The popup has no study storage");
    },
    browserLocales,
  };

  const host: PopupHost = {
    send,
    settings: { get: () => settings.getExtension(), save: (patch) => settings.saveExtension(patch) },
    requestOrigins: (patterns) => permissions.request({ origins: [...patterns] }),
    closeWindow,
    reload: () => runtime.reload(),
    updateRequired: {
      get: () => updateRequired,
      subscribe(listener) {
        updateListeners.add(listener);
        return () => updateListeners.delete(listener);
      },
    },
  };
  return { platform, host };
}
