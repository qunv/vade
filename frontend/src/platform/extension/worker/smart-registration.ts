// Dynamic registration of the Smart Capture content script, ported from syncSmartCaptureRegistration and
// the inject helpers in extension/chrome/service-worker.js. It is registered only while the feature is
// enabled and only for origins the user granted: localhost always, https after the optional permission.
import {
  SMART_CAPTURE_HTTPS_PATTERN,
  SMART_CAPTURE_LOCAL_MATCHES,
  SMART_CAPTURE_SCRIPT_ID,
} from "../../../core/capture/smart-capture";
import type { ExtensionSettings } from "../../../core/extension/settings";

export const SMART_CAPTURE_FILE = "smart-capture.js";

export interface SmartRegistrationResult {
  enabled: boolean;
  httpsGranted: boolean;
  matches: string[];
  injectedTabs: number;
}

export const isScriptableURL = (url = "") => url.startsWith("http://") || url.startsWith("https://");

export function createSmartRegistration({
  scripting,
  permissions,
  tabs,
  getSettings,
}: {
  scripting: Pick<typeof chrome.scripting, "registerContentScripts" | "unregisterContentScripts" | "executeScript">;
  permissions: Pick<typeof chrome.permissions, "contains">;
  tabs: Pick<typeof chrome.tabs, "query">;
  getSettings: () => Promise<ExtensionSettings>;
}) {
  const granted = (origin: string) => permissions.contains({ origins: [origin] }).catch(() => false);

  async function injectIntoTab(tabId: number | undefined): Promise<boolean> {
    if (!tabId) return false;
    try {
      await scripting.executeScript({ target: { tabId }, files: [SMART_CAPTURE_FILE] });
      return true;
    } catch {
      // Restricted pages, missing host permission, or tabs closing during reconciliation are safe to skip.
      return false;
    }
  }

  async function injectIntoOpenTabs(matches: string[]): Promise<number> {
    let open: chrome.tabs.Tab[];
    try {
      open = await tabs.query({ url: matches });
    } catch {
      return 0;
    }
    let injected = 0;
    for (const tab of open) {
      if (!tab.id || !isScriptableURL(tab.url)) continue;
      if (await injectIntoTab(tab.id)) injected += 1;
    }
    return injected;
  }

  /** Unregisters, then registers again for the currently granted origins; calls are serialized. */
  let queue: Promise<unknown> = Promise.resolve();
  const reconcile = async (): Promise<SmartRegistrationResult> => {
    const settings = await getSettings();
    try {
      await scripting.unregisterContentScripts({ ids: [SMART_CAPTURE_SCRIPT_ID] });
    } catch {
      // The script may not have been registered yet.
    }
    if (!settings.smartCaptureEnabled) return { enabled: false, httpsGranted: false, matches: [], injectedTabs: 0 };
    const httpsGranted = await granted(SMART_CAPTURE_HTTPS_PATTERN);
    const matches: string[] = [];
    for (const pattern of SMART_CAPTURE_LOCAL_MATCHES) if (await granted(pattern)) matches.push(pattern);
    if (httpsGranted) matches.push(SMART_CAPTURE_HTTPS_PATTERN);
    if (matches.length === 0) return { enabled: true, httpsGranted: false, matches, injectedTabs: 0 };
    await scripting.registerContentScripts([
      {
        id: SMART_CAPTURE_SCRIPT_ID,
        js: [SMART_CAPTURE_FILE],
        matches,
        runAt: "document_idle",
        persistAcrossSessions: true,
      },
    ]);
    return { enabled: true, httpsGranted, matches, injectedTabs: await injectIntoOpenTabs(matches) };
  };

  return {
    sync(): Promise<SmartRegistrationResult> {
      const next = queue.then(reconcile, reconcile);
      queue = next.catch(() => undefined);
      return next;
    },
    /** `tabs.onActivated`: catches tabs opened before the feature was enabled. */
    async injectIfEnabled(tabId: number): Promise<boolean> {
      const settings = await getSettings().catch(() => null);
      if (!settings?.smartCaptureEnabled) return false;
      return injectIntoTab(tabId);
    },
  };
}
