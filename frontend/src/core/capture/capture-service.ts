// Manual capture for the web app: the platform-neutral counterpart of the
// extension worker's `capture.manual` and `capture.senses.preview` handlers.
import type { ApiClient } from "../api/client";
import type { StorageArea } from "../storage-area";
import type { ReadingArticle, ReadingExpression } from "../reading/reading-ui";
import {
  buildCapturePayload,
  inferItemType,
  normalizeSelectedText,
  type PreferredSenseInput,
  type CapturePayload,
} from "./capture";
import { prepareReadingExpressionCapture, readingCaptureProvenance } from "./reading-capture";
import type { SmartPreviewInput } from "./smart-capture";
import {
  captureState,
  enqueueCapture,
  flushCaptureOutbox,
  getCaptureOutboxStatus,
  getCaptureOutboxEntries,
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
  readonly source_name?: string | null;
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
  /**
   * Saves expressions picked from a Today's Reading article (at most 10).
   * Provenance keeps only the article link, never its headline or excerpt.
   */
  captureReading(article: ReadingArticle, expressions: readonly ReadingExpression[]): Promise<ReadingCaptureResult>;
  readingOutbox(): Promise<ReadingCaptureOutbox>;
  flush(): Promise<CaptureOutboxStatus & { sent: number }>;
  status(): Promise<CaptureOutboxStatus>;
}

export interface ReadingCaptureResult {
  readonly requested: number;
  /** Expression IDs confirmed by the server. */
  readonly saved: readonly string[];
  /** Expression IDs the server permanently rejected. */
  readonly rejected: readonly string[];
  readonly pending: readonly string[];
}

export interface ReadingCaptureOutbox {
  readonly pending: readonly string[];
  readonly failed: readonly string[];
}

/** A queued word can appear in several stories in the digest. */
export const readingCaptureKey = (text: unknown) => normalizeSelectedText(text).toLowerCase();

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
  manualClient,
  withOutboxLock = (run) => run(),
}: {
  api: ApiClient;
  outboxStorage: StorageArea;
  languages: () => { sourceLanguage: string; translationLanguage: string };
  appVersion: string;
  withOutboxLock?: <T>(run: () => Promise<T>) => Promise<T>;
  /** Who made a manual capture; the extension sends its installation and version like the legacy worker. */
  manualClient?: { installationId: string | null; metadata: Record<string, unknown> };
}): CaptureService {
  const send = (payload: unknown) =>
    api.request("/v1/vocabulary/captures", { method: "POST", body: JSON.stringify(payload) });
  const flush = () => flushCaptureOutbox(send, outboxStorage);
  async function readingOutbox(): Promise<ReadingCaptureOutbox> {
    const { sourceLanguage, translationLanguage } = languages();
    const entries = await getCaptureOutboxEntries(outboxStorage);
    const forReading = (payload: CapturePayload) =>
      payload.metadata.origin === "TODAYS_READING" &&
      payload.source_language === sourceLanguage.trim().toLowerCase() &&
      payload.translation_language === translationLanguage.trim().toLowerCase();
    return {
      pending: entries.pending.filter(forReading).map((payload) => readingCaptureKey(payload.text)),
      failed: entries.failed.filter(forReading).map((payload) => readingCaptureKey(payload.text)),
    };
  }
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
        installationId: manualClient?.installationId ?? null,
        metadata: manualClient?.metadata ?? { web_app_version: appVersion, capture_surface: "web_manual" },
      });
      return withOutboxLock(async () => {
        await enqueueCapture(payload, outboxStorage);
        await flush();
        return { outcome: await captureState(payload.client_capture_id, outboxStorage) };
      });
    },
    // Port of queueReadingCaptures in extension/chrome/service-worker.js.
    captureReading: (article, expressions) =>
      withOutboxLock(async () => {
        const { sourceLanguage, translationLanguage } = languages();
        const analysisContext = String(article.summary ?? "").trim() || null;
        const provenance = readingCaptureProvenance(article);
        const queued: { expressionId: string; captureId: string }[] = [];
        const existing = new Set((await readingOutbox()).pending);
        const pending: string[] = [];
        for (const expression of expressions.slice(0, 10)) {
          const expressionId = String(expression.id ?? "");
          if (existing.has(readingCaptureKey(expression.text))) {
            pending.push(expressionId);
            continue;
          }
          const prepared = await prepareReadingExpressionCapture(expression, {
            sourceLanguage,
            translationLanguage,
            contextSentence: analysisContext,
            previewVocabularySenses: (request) =>
              api.request<SmartPreviewInput>("/v1/vocabulary/senses/preview", {
                method: "POST",
                body: JSON.stringify(request),
              }),
          });
          if (!prepared) continue;
          const topicIds = Array.isArray(article.topic_ids) ? article.topic_ids : [];
          const payload = buildCapturePayload({
            text: prepared.text,
            sourceLanguage,
            translationLanguage,
            sourceType: "WEB",
            itemType: prepared.itemType,
            pageUrl: provenance.pageUrl,
            pageTitle: provenance.pageTitle,
            contextSentence: provenance.contextSentence,
            contextBefore: provenance.contextBefore,
            contextAfter: provenance.contextAfter,
            anchorData: provenance.anchorData,
            preferredSense: prepared.preferredSense,
            metadata: {
              web_app_version: appVersion,
              capture_surface: "todays_reading",
              origin: "TODAYS_READING",
              reading_article_id: String(article.id ?? "").slice(0, 128),
              reading_source_id: String(article.source_id ?? "").slice(0, 64),
              reading_source_article_id: String(article.source_article_id ?? "").slice(0, 256),
              reading_event_id: String(article.event_id ?? "").slice(0, 64),
              reading_topic_ids: topicIds
                .slice(0, 8)
                .map((value) => String(value ?? "").slice(0, 64))
                .filter(Boolean),
              reading_topic_label: String(article.topic_label ?? article.topic ?? "").slice(0, 120),
              reading_publisher: String(article.publisher ?? "").slice(0, 120),
              reading_topic: String(article.topic ?? "").slice(0, 120),
              reading_english_score: Number(article.english_score ?? 0),
              reading_news_score: Number(article.news_score ?? 0),
              reading_lexical_preview: prepared.enrichmentReady ? "READY" : "DEFERRED",
            },
          });
          await enqueueCapture(payload, outboxStorage);
          queued.push({ expressionId, captureId: payload.client_capture_id });
          existing.add(readingCaptureKey(payload.text));
        }
        if (queued.length) await flush();
        const saved: string[] = [];
        const rejected: string[] = [];
        for (const item of queued) {
          const state = await captureState(item.captureId, outboxStorage);
          ({ failed: rejected, pending, sent: saved })[state].push(item.expressionId);
        }
        return { requested: saved.length + pending.length + rejected.length, saved, rejected, pending };
      }),
    readingOutbox,
    flush: () => withOutboxLock(flush),
    status: () => getCaptureOutboxStatus(outboxStorage),
  };
}
