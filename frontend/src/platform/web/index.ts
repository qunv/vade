import { createApiClient } from "../../core/api/client";
import type { Platform } from "../../core/ports";
import { createWebAuthSession } from "./auth";
import { createWebKvStore } from "./kv";
import { createWebSettingsStore } from "./settings";

function safeLocalStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export function createWebPlatform(origin: string = window.location.origin): Platform {
  const storage = safeLocalStorage();
  const auth = createWebAuthSession({ baseUrl: origin });
  return {
    kind: "web",
    version: __APP_VERSION__,
    auth,
    api: createApiClient({ baseUrl: origin, auth }),
    settings: createWebSettingsStore(createWebKvStore(storage), storage),
    browserLocales: navigator.languages.length ? navigator.languages : [navigator.language],
  };
}
