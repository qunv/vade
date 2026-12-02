// Shared fakes for the worker tests: no real Chrome, no network.
import { vi } from "vitest";
import { createMemoryStorageArea } from "../../../core/storage-area";
import type { WorkerChrome } from "./worker";

export const EXTENSION_ID = "abcdefghijklmnopabcdefghijklmnop";
export const EXTENSION_URL = `chrome-extension://${EXTENSION_ID}/`;
export const API = "https://api.example.com";
export const USER = { id: "u1", email: "a@example.com", display_name: "Ann" };
export const ACCOUNT = { baseUrl: API, userId: USER.id };

export const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
export const ok = (data: unknown) => json(200, { data });

export type FetchHandler = (url: string, init: RequestInit) => Response | Promise<Response>;

export function fakeFetch(handler: FetchHandler) {
  const calls: { url: string; path: string; init: RequestInit; headers: Headers }[] = [];
  const fetchImpl = vi.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ url, path: url.replace(API, ""), init, headers: new Headers(init.headers) });
    return handler(url, init);
  });
  return { fetchImpl, calls };
}

export function fakeChrome() {
  const local = createMemoryStorageArea();
  const session = createMemoryStorageArea();
  const setAccessLevel = vi.fn(async () => undefined);
  const alarmsStore = new Map<string, unknown>();
  const visible: Record<string, boolean> = {};
  const api = {
    runtime: {
      id: EXTENSION_ID,
      getURL: (path: string) => `${EXTENSION_URL}${path}`,
      getManifest: () => ({ version: "9.9.9" }),
    },
    storage: { local: { ...local, setAccessLevel }, session: { ...session, setAccessLevel } },
    alarms: {
      clear: vi.fn(async (name: string) => alarmsStore.delete(name)),
      create: vi.fn(async (name: string, info: unknown) => void alarmsStore.set(name, info)),
      get: vi.fn(async (name?: string) =>
        name && alarmsStore.has(name) ? ({ name } as chrome.alarms.Alarm) : undefined,
      ),
    },
    notifications: {
      clear: vi.fn(async (id: string) => Reflect.deleteProperty(visible, id)),
      create: vi.fn(async (id: string) => ((visible[id] = true), id)),
      getAll: vi.fn(async () => ({ ...visible })),
    },
    action: { setBadgeText: vi.fn(async () => undefined), setBadgeBackgroundColor: vi.fn(async () => undefined) },
    contextMenus: { removeAll: vi.fn(async () => undefined), create: vi.fn() },
    scripting: {
      executeScript: vi.fn<(injection: unknown) => Promise<unknown[]>>(async () => []),
      registerContentScripts: vi.fn(async () => undefined),
      unregisterContentScripts: vi.fn(async () => undefined),
    },
    permissions: { contains: vi.fn<(query: { origins?: string[] }) => Promise<boolean>>(async () => false) },
    tabs: {
      create: vi.fn(async () => ({}) as chrome.tabs.Tab),
      query: vi.fn(async () => [] as chrome.tabs.Tab[]),
      onActivated: { addListener: vi.fn() },
    },
    identity: {
      getRedirectURL: (path: string) => `https://${EXTENSION_ID}.chromiumapp.org/${path}`,
      launchWebAuthFlow: vi.fn(async () => undefined as string | undefined),
    },
  };
  return { api, chrome: api as unknown as WorkerChrome, local, session, alarmsStore, visible };
}

export const baseSettings = { apiBaseUrl: API, sourceLanguage: "en", translationLanguage: "vi" };

export async function seedSession(
  chromeFake: ReturnType<typeof fakeChrome>,
  access = "access-1",
  refresh = "refresh-1",
) {
  await chromeFake.session.set({
    "auth.access": access,
    "auth.refresh": refresh,
    "auth.base": API,
    "auth.id": crypto.randomUUID(),
    user: USER,
  });
}
