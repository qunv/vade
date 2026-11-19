// Manual capture for the web app: the platform-neutral counterpart of the
// extension worker's `capture.manual` and `capture.senses.preview` handlers.
import type { ApiClient } from "../api/client";
import type { StorageArea } from "../storage-area";
import { buildCapturePayload, inferItemType, normalizeSelectedText, type PreferredSenseInput } from "./capture";
import {
  captureState,
  enqueueCapture,
  flushCaptureOutbox,
  getCaptureOutboxStatus,
  type CaptureOutboxStatus,
} from "./capture-outbox";

/** A dictionary sense suggested before saving (POST /v1/vocabulary/senses/preview). */
export interface SensePreview {
  readonly position: number;
  readonly part_of_speech?: string | null;
  readonly meaning_text?: string | null;
  readonly definition_text?: string | null;
  readonly definition_en?: string | null;
  readonly example_sentence?: string | null;
  readonly synonyms?: readonly string[] | null;
  readonly recommended?: boolean;
}

export interface ManualCaptureInput {
  readonly text: string;
  readonly customMeaning?: string;
  readonly personalNote?: string;
  readonly preferredSense?: PreferredSenseInput | null;
}

export interface CaptureService {
  previewSenses(text: string): Promise<SensePreview[]>;
  /**
   * Stores the capture durably, then tries to send it. `outcome` is this
   * capture's own result: sent, queued for later (offline), or rejected.
   */
  captureManual(input: ManualCaptureInput): Promise<{ outcome: "sent" | "pending" | "failed" }>;
  flush(): Promise<CaptureOutboxStatus & { sent: number }>;
  status(): Promise<CaptureOutboxStatus>;
}

/** Normalization used to tell whether a sense preview still matches the typed term. */
export function normalizeSenseTerm(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

/** Sense previews are only fetched for a single word of at least two letters. */
export function shouldPreviewSenses(term: string): boolean {
  return term.length >= 2 && !term.includes(" ");
}

export function createCaptureService({
  api,
  outboxStorage,
  languages,
  appVersion,
}: {
  api: ApiClient;
  outboxStorage: StorageArea;
  languages: () => { sourceLanguage: string; translationLanguage: string };
  appVersion: string;
}): CaptureService {
  const send = (payload: unknown) =>
    api.request("/v1/vocabulary/captures", { method: "POST", body: JSON.stringify(payload) });
  const flush = () => flushCaptureOutbox(send, outboxStorage);
  return {
    async previewSenses(text) {
      const term = normalizeSelectedText(text);
      if (!term) return [];
      const { sourceLanguage, translationLanguage } = languages();
      const data = await api.request<{ meanings?: unknown }>("/v1/vocabulary/senses/preview", {
        method: "POST",
        body: JSON.stringify({
          text: term,
          source_language: sourceLanguage,
          translation_language: translationLanguage,
          item_type: inferItemType(term),
          context_sentence: null,
        }),
      });
      return Array.isArray(data?.meanings) ? (data.meanings as SensePreview[]) : [];
    },
    async captureManual(input) {
      const { sourceLanguage, translationLanguage } = languages();
      const payload = buildCapturePayload({
        text: input.text,
        customMeaning: input.customMeaning,
        personalNote: input.personalNote,
        preferredSense: input.preferredSense ?? null,
        sourceLanguage,
        translationLanguage,
        sourceType: "MANUAL",
        metadata: { web_app_version: appVersion, capture_surface: "web_manual" },
      });
      await enqueueCapture(payload, outboxStorage);
      await flush();
      return { outcome: await captureState(payload.client_capture_id, outboxStorage) };
    },
    flush,
    status: () => getCaptureOutboxStatus(outboxStorage),
  };
}
