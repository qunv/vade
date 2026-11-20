import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../../core/api/errors";
import type { AuthState } from "../../core/auth/types";
import { DEFAULT_EXTENSION_SETTINGS } from "../../core/extension/settings";
import { createMemoryStorageArea } from "../../core/storage-area";
import { createPopupPlatform } from "./popup-platform";
import { createExtensionSettingsStore } from "./settings";

const user = { id: "u1", email: "ann@example.com", displayName: "Ann" };

function setup(reply: (envelope: { type: string; payload: unknown }) => unknown) {
  const runtime = {
    sendMessage: vi.fn(async (envelope: { type: string; payload: unknown }) => reply(envelope)),
    getManifest: () => ({ version: "1.2.3" }),
    reload: vi.fn(),
  };
  const permissions = { request: vi.fn(() => Promise.resolve(true)) };
  const closeWindow = vi.fn();
  const settings = createExtensionSettingsStore(DEFAULT_EXTENSION_SETTINGS, createMemoryStorageArea(), {
    addListener: vi.fn(),
    removeListener: vi.fn(),
  });
  return {
    ...createPopupPlatform({ settings, runtime, permissions, closeWindow, browserLocales: ["vi"] }),
    runtime,
    permissions,
    closeWindow,
  };
}

describe("popup platform", () => {
  it("restores the session from auth.status and never holds a token", async () => {
    const { platform } = setup(() => ({ ok: true, data: { authenticated: true, user } }));
    const states: AuthState[] = [];
    platform.auth.subscribe((state) => states.push(state));
    expect(platform.auth.getState()).toEqual({ status: "loading" });
    await platform.auth.restore();
    expect(states).toEqual([{ status: "signedIn", user }]);
    expect(platform.auth.getAccessToken()).toBeNull();
    await expect(platform.auth.refresh()).resolves.toBe(false);
    await expect(platform.auth.exchangeSSOCode("x")).rejects.toThrow();
    await expect(platform.auth.exchangeHandoffCode("x")).rejects.toThrow();
    expect(platform).toMatchObject({ kind: "extension", version: "1.2.3", browserLocales: ["vi"] });
  });

  it("reports an unreachable worker as unavailable and flags the update notice", async () => {
    const { platform, host } = setup(() => {
      throw new Error("Extension context invalidated.");
    });
    const notified = vi.fn();
    host.updateRequired.subscribe(notified);
    await expect(platform.auth.restore()).resolves.toEqual({ status: "unavailable" });
    expect(host.updateRequired.get()).toBe(true);
    expect(notified).toHaveBeenCalledTimes(1);
  });

  it("signs in, signs up, out and through SSO via messages", async () => {
    const { platform, runtime } = setup(({ type }) => ({
      ok: true,
      data: type === "auth.signup" || type === "auth.signout" ? {} : { authenticated: true, user },
    }));
    await expect(platform.auth.signIn("ann@example.com", "pw")).resolves.toEqual(user);
    expect(platform.auth.getState()).toEqual({ status: "signedIn", user });
    await platform.auth.signUp("Ann", "ann@example.com", "pw");
    await platform.auth.signOut();
    expect(platform.auth.getState()).toEqual({ status: "signedOut" });
    await platform.auth.startSSO("google");
    expect(platform.auth.getState()).toEqual({ status: "signedIn", user });
    expect(runtime.sendMessage.mock.calls.map(([envelope]) => envelope)).toEqual([
      { type: "auth.signin", payload: { email: "ann@example.com", password: "pw" } },
      { type: "auth.signup", payload: { displayName: "Ann", email: "ann@example.com", password: "pw" } },
      { type: "auth.signout", payload: {} },
      { type: "auth.sso.signin", payload: { provider: "google" } },
    ]);
  });

  it("forwards API requests with a parsed JSON body", async () => {
    const { platform, runtime } = setup(() => ({ ok: true, data: { done: true } }));
    await expect(
      platform.api.request("/v1/things", { method: "POST", body: JSON.stringify({ a: 1 }) }),
    ).resolves.toEqual({ done: true });
    await platform.api.request("/v1/things");
    expect(runtime.sendMessage.mock.calls.map(([envelope]) => envelope)).toEqual([
      { type: "api.request", payload: { path: "/v1/things", method: "POST", body: { a: 1 } } },
      { type: "api.request", payload: { path: "/v1/things", method: "GET", body: undefined } },
    ]);
  });

  it("rethrows worker errors as ApiError", async () => {
    const { platform } = setup(() => ({
      ok: false,
      error: { status: 401, code: "AUTH_INVALID_CREDENTIALS", serverMessage: "" },
    }));
    await expect(platform.auth.signIn("a@b.c", "x")).rejects.toBeInstanceOf(ApiError);
  });

  it("host: permissions, window, reload and settings", async () => {
    const { host, permissions, closeWindow, runtime } = setup(() => ({ ok: true, data: {} }));
    await expect(host.requestOrigins(["https://*/*"])).resolves.toBe(true);
    expect(permissions.request).toHaveBeenCalledWith({ origins: ["https://*/*"] });
    host.closeWindow();
    host.reload();
    expect(closeWindow).toHaveBeenCalled();
    expect(runtime.reload).toHaveBeenCalled();
    await host.settings.save({ savePageUrl: false });
    expect(host.settings.get().savePageUrl).toBe(false);
    await expect(host.settings.save({ apiBaseUrl: "http://example.com" })).rejects.toThrow();
  });

  it("refuses study storage: the popup never studies", () => {
    expect(() => setup(() => ({ ok: true, data: {} })).platform.studyStorage("u1")).toThrow();
  });
});
