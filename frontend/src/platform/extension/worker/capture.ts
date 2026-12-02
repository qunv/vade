// Manual capture and the "save selection" context menu, ported from extension/chrome/service-worker.js.
// Smart Capture (content script, selection bubble) arrives in the next slice.
import type { ApiClient } from "../../../core/api/client";
import { ApiError } from "../../../core/api/errors";
import { applyCapturePrivacy, buildCapturePayload } from "../../../core/capture/capture";
import { enqueueCapture } from "../../../core/capture/capture-outbox";
import { createCaptureService, type CaptureService } from "../../../core/capture/capture-service";
import type { ExtensionSettings } from "../../../core/extension/settings";
import type { I18n } from "../../../core/i18n/types";
import type { StorageArea } from "../../../core/storage-area";
import type { ExtensionAccount } from "../auth";
import { installationIdFor } from "./registration";
import type { WorkerOutbox } from "./outbox";

export const MENU_CAPTURE_SELECTION = "vade-capture-selection";

export interface SelectionContext {
  pageUrl: string;
  pageTitle: string;
  contextSentence: string | null;
  anchorData: { start_offset: number; end_offset: number };
}

/** Runs inside the page through chrome.scripting.executeScript: it must not reference anything outside itself. */
export function extractSelectionContext(): SelectionContext | null {
  const selection = getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  let node: Node | null = range.commonAncestorContainer;
  if (node.nodeType === Node.TEXT_NODE) node = node.parentElement;
  const element = node instanceof Element ? node : null;
  const container = element?.closest("p,li,blockquote,article,section,main,div") ?? element;
  const text = container instanceof HTMLElement ? container.innerText : "";
  const context = (text || selection.toString()).replace(/\s+/g, " ").trim().slice(0, 8192);
  return {
    pageUrl: location.href,
    pageTitle: range.commonAncestorContainer.ownerDocument?.title ?? "",
    contextSentence: context || null,
    anchorData: { start_offset: range.startOffset, end_offset: range.endOffset },
  };
}

const isScriptableURL = (url = "") => url.startsWith("http://") || url.startsWith("https://");

async function requireCaptureAccount(
  currentAccount: () => Promise<ExtensionAccount | null>,
): Promise<ExtensionAccount> {
  const account = await currentAccount();
  if (!account) throw new ApiError({ status: 401, code: "CLIENT_AUTH_REQUIRED" });
  return account;
}

/** `capture.manual` and `capture.senses.preview`. */
export function createManualCapture({
  api,
  local,
  currentAccount,
  getSettings,
  outbox,
  version,
}: {
  api: (account: ExtensionAccount) => ApiClient;
  local: StorageArea;
  currentAccount: () => Promise<ExtensionAccount | null>;
  getSettings: () => Promise<ExtensionSettings>;
  outbox: Pick<WorkerOutbox, "storage" | "updateBadge">;
  version: string;
}) {
  // The service reads languages synchronously, so it is built per call from fresh settings.
  async function service(): Promise<CaptureService> {
    const account = await requireCaptureAccount(currentAccount);
    const settings = await getSettings();
    return createCaptureService({
      api: api(account),
      outboxStorage: outbox.storage(account),
      languages: () => ({
        sourceLanguage: settings.sourceLanguage,
        translationLanguage: settings.translationLanguage,
      }),
      appVersion: version,
      manualClient: {
        installationId: await installationIdFor(local, account),
        metadata: { extension_version: version },
      },
    });
  }
  return {
    async previewSenses(text: string) {
      return (await service()).previewSenses(text);
    },
    async captureManual(input: Parameters<CaptureService["captureManual"]>[0]) {
      const result = await (await service()).captureManual(input);
      await outbox.updateBadge();
      return result;
    },
  };
}

export function createSelectionCapture({
  local,
  currentAccount,
  scripting,
  getSettings,
  outbox,
  version,
}: {
  local: StorageArea;
  currentAccount: () => Promise<ExtensionAccount | null>;
  scripting: Pick<typeof chrome.scripting, "executeScript">;
  getSettings: () => Promise<ExtensionSettings>;
  outbox: Pick<WorkerOutbox, "storage" | "flushAll" | "updateBadge">;
  version: string;
}) {
  return async function captureFromSelection(info: chrome.contextMenus.OnClickData, tab?: chrome.tabs.Tab) {
    const account = await requireCaptureAccount(currentAccount);
    const settings = await getSettings();
    let page: Record<string, unknown> = {
      pageUrl: tab?.url ?? null,
      pageTitle: tab?.title ?? null,
      contextSentence: null,
      anchorData: { frame_id: info.frameId ?? 0 },
    };
    if (settings.saveContext && tab?.id !== undefined && isScriptableURL(tab.url)) {
      try {
        const [result] = await scripting.executeScript({
          target: { tabId: tab.id, frameIds: info.frameId !== undefined ? [info.frameId] : undefined },
          func: extractSelectionContext,
        });
        if (result?.result) page = { ...page, ...result.result };
      } catch {
        // selectionText + tab metadata are still sufficient for capture.
      }
    }
    const retained = applyCapturePrivacy(page, settings);
    const payload = buildCapturePayload({
      text: info.selectionText,
      sourceLanguage: settings.sourceLanguage,
      translationLanguage: settings.translationLanguage,
      sourceType: "WEB",
      installationId: await installationIdFor(local, account),
      pageUrl: retained.pageUrl,
      pageTitle: retained.pageTitle,
      contextSentence: retained.contextSentence,
      contextBefore: retained.contextBefore,
      contextAfter: retained.contextAfter,
      anchorData: retained.anchorData,
      metadata: { extension_version: version },
    });
    await enqueueCapture(payload, outbox.storage(account));
    await outbox.updateBadge();
    await outbox.flushAll();
  };
}

/** Context menu entries are recreated, never patched; calls are serialized so they cannot interleave. */
export function createContextMenu({
  contextMenus,
  getI18n,
}: {
  contextMenus: Pick<typeof chrome.contextMenus, "removeAll" | "create">;
  getI18n: () => Promise<I18n>;
}) {
  let queue: Promise<unknown> = Promise.resolve();
  const rebuild = async () => {
    const title = (await getI18n()).t("capture.contextMenu");
    await contextMenus.removeAll();
    contextMenus.create({ id: MENU_CAPTURE_SELECTION, title, contexts: ["selection"] });
  };
  return {
    sync(): Promise<void> {
      const next = queue.then(rebuild, rebuild);
      queue = next.catch(() => undefined);
      return next;
    },
  };
}
