import type { PlatformInfo } from "../../core/ports";

// The full extension platform (chrome.storage session auth, messaging) arrives in P5.
export function createExtensionPlatformInfo(runtime: typeof chrome.runtime = chrome.runtime): PlatformInfo {
  return { kind: "extension", version: runtime.getManifest().version };
}
