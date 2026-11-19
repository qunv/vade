import { createApiClient } from "../../core/api/client";
import type { Platform } from "../../core/ports";
import { createWebAuthSession } from "./auth";
import { createWebKvStore } from "./kv";
import { createWebSettingsStore } from "./settings";
import { scopedStorageArea } from "../../core/storage-area";
import { createIndexedDbArea, createWebStorageArea } from "./storage-areas";

function safeLocalStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

function safeSessionStorage(): Storage | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

export function createWebPlatform(origin: string = window.location.origin): Platform {
  const storage = safeLocalStorage();
  const sessionArea = createWebStorageArea(safeSessionStorage(), "vade.");
  const outboxArea = createIndexedDbArea();
  const auth = createWebAuthSession({ baseUrl: origin });
  return {
    kind: "web",
    version: __APP_VERSION__,
    auth,
    api: createApiClient({ baseUrl: origin, auth }),
    settings: createWebSettingsStore(createWebKvStore(storage), storage),
    studyStorage: (userId) => ({
      session: scopedStorageArea(sessionArea, `user:${userId}:`),
      outbox: scopedStorageArea(outboxArea, `user:${userId}:`),
    }),
    browserLocales: navigator.languages.length ? navigator.languages : [navigator.language],
  };
}
