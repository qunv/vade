import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { vi } from "vitest";
import { ApiError } from "../core/api/errors";
import type { AuthSession, AuthState, AuthUser } from "../core/auth/types";
import type { Platform } from "../core/ports";
import { createWebKvStore } from "../platform/web/kv";
import { createWebSettingsStore } from "../platform/web/settings";
import { Root } from "../ui/Root";
import { webRoutes } from "../ui/routes";

export const testUser: AuthUser = { id: "u1", email: "ann@example.com", displayName: "Ann" };

/** In-memory AuthSession whose server behaviour each test can script. */
export function fakeAuth(initial: AuthState["status"] = "signedOut") {
  let state: AuthState = initial === "signedIn" ? { status: "signedIn", user: testUser } : { status: initial };
  const listeners = new Set<(state: AuthState) => void>();
  const set = (next: AuthState) => {
    state = next;
    listeners.forEach((listener) => listener(state));
  };
  const signIn = () => {
    set({ status: "signedIn", user: testUser });
    return Promise.resolve(testUser);
  };
  const auth = {
    getState: () => state,
    subscribe: (listener: (state: AuthState) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getAccessToken: () => (state.status === "signedIn" ? "token" : null),
    restore: vi.fn(() => Promise.resolve(state)),
    refresh: vi.fn(() => Promise.resolve(state.status === "signedIn")),
    signIn: vi.fn(signIn),
    signUp: vi.fn(() => Promise.resolve()),
    signOut: vi.fn(() => {
      set({ status: "signedOut" });
      return Promise.resolve();
    }),
    ssoProviders: vi.fn(() => Promise.resolve({ google: false, apple: false })),
    startSSO: vi.fn(() => Promise.resolve()),
    exchangeSSOCode: vi.fn(signIn),
    exchangeHandoffCode: vi.fn(signIn),
  } satisfies AuthSession;
  return { auth, set };
}

export function rejectWith(code: string, status = 401) {
  return () => Promise.reject(new ApiError({ code, status }));
}

export function renderApp(path: string, auth: AuthSession, locales: readonly string[] = ["en-US"]) {
  window.localStorage.clear();
  const platform: Platform = {
    kind: "web",
    version: "test",
    auth,
    api: { request: vi.fn() },
    settings: createWebSettingsStore(createWebKvStore(window.localStorage), window.localStorage),
    browserLocales: locales,
  };
  const router = createMemoryRouter(webRoutes, { initialEntries: [path] });
  const view = render(
    <Root platform={platform}>
      <RouterProvider router={router} />
    </Root>,
  );
  return { ...view, router, platform };
}
