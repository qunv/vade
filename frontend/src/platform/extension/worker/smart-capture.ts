// Smart Capture, worker side: lookup in the local index, sense preview, capture and the index refresh,
// ported from extension/chrome/service-worker.js. The content script is untrusted page-side code: it only
// sends the selection and page facts, and everything privacy- or identity-related is decided here.
import type { ApiClient } from "../../../core/api/client";
import { ApiError, isRecord } from "../../../core/api/errors";
import { getVocabularyDetail } from "../../../core/api/library";
import {
  applyCapturePrivacy,
  buildCapturePayload,
  inferItemType,
  normalizeSelectedText,
} from "../../../core/capture/capture";
import { enqueueCapture } from "../../../core/capture/capture-outbox";
import {
  buildSmartCaptureCopy,
  buildSmartIndex,
  buildSmartSensePreview,
  findSmartIndexItem,
  normalizeSmartTerm,
  type SmartIndexItem,
  type SmartPreviewInput,
  type SmartPreviewMeaning,
  type SmartSensePreview,
} from "../../../core/capture/smart-capture";
import type { ExtensionSettings } from "../../../core/extension/settings";
import type { SmartCaptureRequest, SmartLookupResult } from "../../../core/extension/messages";
import type { I18n } from "../../../core/i18n/types";
import { scopedStorageArea, type StorageArea } from "../../../core/storage-area";
import type { ExtensionAccount } from "../auth";
import type { WorkerOutbox } from "./outbox";
import { installationIdFor } from "./registration";

export const SMART_INDEX_KEY = "smartCaptureIndex";
const SMART_INDEX_LIMIT = 100;

export function smartIndexStorage(local: StorageArea, account: ExtensionAccount): StorageArea {
  return scopedStorageArea(
    local,
    `smart:${encodeURIComponent(account.baseUrl)}:${encodeURIComponent(account.userId)}:`,
  );
}

export function createSmartCapture({
  api,
  currentAccount,
  local,
  getSettings,
  getI18n,
  outbox,
  openWeb,
  version,
}: {
  api: (account: ExtensionAccount) => ApiClient;
  currentAccount: () => Promise<ExtensionAccount | null>;
  local: StorageArea;
  getSettings: () => Promise<ExtensionSettings>;
  getI18n: () => Promise<I18n>;
  outbox: Pick<WorkerOutbox, "storage" | "flushAll" | "updateBadge">;
  openWeb: (next: string) => Promise<{ url: string; handoff: boolean }>;
  version: string;
}) {
  async function readIndex(account: ExtensionAccount): Promise<SmartIndexItem[]> {
    const stored = (await smartIndexStorage(local, account).get(SMART_INDEX_KEY))[SMART_INDEX_KEY];
    return Array.isArray(stored) ? (stored as SmartIndexItem[]) : [];
  }

  async function requireAccount(): Promise<ExtensionAccount> {
    const account = await currentAccount();
    if (!account)
      throw new ApiError({
        status: 401,
        code: "CLIENT_AUTH_REQUIRED",
        serverMessage: (await getI18n()).t("smart.signInRequired"),
      });
    return account;
  }

  async function lookup(text: string): Promise<SmartLookupResult> {
    const [account, settings, i18n] = await Promise.all([currentAccount(), getSettings(), getI18n()]);
    const index = account ? await readIndex(account) : [];
    const exactItem = account
      ? findSmartIndexItem(index, text, {
          sourceLanguage: settings.sourceLanguage,
          translationLanguage: settings.translationLanguage,
        })
      : null;
    const fallbackItem = account && !exactItem ? findSmartIndexItem(index, text) : null;
    const item = exactItem ?? fallbackItem;
    return {
      authenticated: account !== null,
      copy: buildSmartCaptureCopy(i18n, {
        sourceLanguage: settings.sourceLanguage,
        translationLanguage: settings.translationLanguage,
      }),
      config: {
        savePageUrl: settings.savePageUrl !== false,
        savePageTitle: settings.savePageTitle !== false,
        saveContext: settings.saveContext !== false,
        themeMode: settings.themeMode || "system",
        uiLocale: settings.uiLocale || "system",
      },
      item,
      needsMeaningPreview: Boolean(item && (!exactItem || !String(item.primaryMeaning || "").trim())),
    };
  }

  async function preview(input: {
    text: string;
    existingId?: string | null;
    contextSentence?: string | null;
  }): Promise<SmartSensePreview> {
    const client = api(await requireAccount());
    const settings = await getSettings();
    const text = normalizeSelectedText(input.text);
    if (!text) return buildSmartSensePreview({ meanings: [] });
    if (input.existingId) {
      try {
        const detail = await getVocabularyDetail(client, input.existingId);
        const sameTarget =
          String(detail.translation_language ?? "").toLowerCase() ===
          String(settings.translationLanguage).toLowerCase();
        const meanings = sameTarget ? detail.meanings : [];
        if (meanings.length) {
          return buildSmartSensePreview({
            provider: "library",
            // The server meaning also carries `position` and `definition_en`, which the typed Meaning omits.
            meanings: meanings.map((meaning) => ({
              ...(meaning as unknown as SmartPreviewMeaning),
              recommended: meaning.is_primary === true || meaning.selected === true,
            })),
          });
        }
      } catch {
        // Fall through to the lexical preview so a stale detail never blocks the translation display.
      }
    }
    const result = await client.request<SmartPreviewInput>("/v1/vocabulary/senses/preview", {
      method: "POST",
      body: JSON.stringify({
        text,
        source_language: settings.sourceLanguage,
        translation_language: settings.translationLanguage,
        item_type: inferItemType(text),
        context_sentence: settings.saveContext === false ? null : (input.contextSentence ?? null),
      }),
    });
    return buildSmartSensePreview(result);
  }

  async function refreshIndex(): Promise<SmartIndexItem[]> {
    const account = await currentAccount();
    if (!account) return [];
    const page = await api(account).request<unknown>("/v1/vocabulary?limit=100");
    const index = buildSmartIndex(isRecord(page) && Array.isArray(page.items) ? page.items : []);
    await smartIndexStorage(local, account).set({ [SMART_INDEX_KEY]: index });
    return index;
  }

  /** The bubble shows a just-saved word as saved before the server has enriched it. */
  async function rememberPendingItem(account: ExtensionAccount, text: string): Promise<void> {
    const index = await readIndex(account);
    const normalized = normalizeSmartTerm(text);
    if (!normalized || index.some((item) => item?.normalized === normalized)) return;
    index.unshift({
      normalized,
      id: null,
      displayText: String(text || "").trim(),
      primaryMeaning: "",
      sourceLanguage: "",
      translationLanguage: "",
      phonetic: "",
      learningState: "NEW",
      enrichmentStatus: "PENDING_SYNC",
    });
    await smartIndexStorage(local, account).set({ [SMART_INDEX_KEY]: index.slice(0, SMART_INDEX_LIMIT) });
  }

  async function capture(
    input: SmartCaptureRequest,
  ): Promise<{ pending: number; failed: number; item: SmartIndexItem | null }> {
    const account = await requireAccount();
    const settings = await getSettings();
    const retained = applyCapturePrivacy(
      {
        pageUrl: input.pageUrl ?? null,
        pageTitle: input.pageTitle ?? null,
        contextSentence: input.contextSentence ?? null,
        contextBefore: input.contextBefore ?? null,
        contextAfter: input.contextAfter ?? null,
        anchorData: input.anchorData ?? {},
      },
      settings,
    );
    const payload = buildCapturePayload({
      text: input.text,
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
      preferredSense: input.preferredSense ?? null,
      metadata: { extension_version: version, capture_surface: "selection_bubble" },
    });
    await enqueueCapture(payload, outbox.storage(account));
    await rememberPendingItem(account, payload.text);
    await outbox.updateBadge();
    const result = await outbox.flushAll();
    const { item } = await lookup(payload.text);
    return { pending: result.capture.pending, failed: result.capture.failed, item };
  }

  function open(id?: string | null) {
    return openWeb(id ? `/library/${encodeURIComponent(id)}` : "/library");
  }

  return { lookup, preview, capture, open, refreshIndex };
}

export type SmartCapture = ReturnType<typeof createSmartCapture>;
