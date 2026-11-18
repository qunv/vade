import type { Platform } from "../../core/ports";

export function createExtensionPlatform(runtime: typeof chrome.runtime = chrome.runtime): Platform {
  return { kind: "extension", version: runtime.getManifest().version };
}
