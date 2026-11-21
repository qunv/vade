// Typed Library and vocabulary-detail endpoints (shapes from the Go handlers in
// src/public/httpapi/library_handlers.go and lexical_handlers.go).
import type { PracticeEvent } from "../learning/signals";
import type { ApiClient } from "./client";
import type { VocabularyListItem } from "./vade";

export type LibraryLearningState = "NEW" | "DUE" | "LEARNING" | "DIFFICULT" | "MATURE";
export type LibrarySort = "recent" | "alpha" | "due";

export interface LibraryItem extends VocabularyListItem {
  readonly version?: number;
  readonly tags?: readonly string[];
  readonly due_at?: string | null;
  readonly archived_at?: string | null;
}

export interface LibraryQuery {
  readonly query?: string;
  readonly status?: "ACTIVE" | "ARCHIVED";
  readonly learningState?: LibraryLearningState | "";
  readonly favorite?: boolean;
  readonly sort?: LibrarySort;
  readonly limit?: number;
  readonly cursor?: string;
}

export interface LibraryPage {
  readonly items: LibraryItem[];
  readonly total: number;
  readonly nextCursor: string;
}

export interface Pronunciation {
  readonly id: string;
  readonly locale?: string;
  readonly phonetic?: string | null;
  readonly is_primary?: boolean;
}

export interface Meaning {
  readonly id: string;
  readonly part_of_speech?: string | null;
  readonly meaning_text: string;
  readonly definition_text?: string | null;
  readonly example_sentence?: string | null;
  readonly example_translation?: string | null;
  readonly source_name?: string | null;
  readonly selected?: boolean;
  readonly is_primary?: boolean;
  readonly context_recommended?: boolean;
  readonly synonyms?: readonly string[] | null;
}

export interface CaptureContext {
  readonly id: string;
  readonly page_url?: string | null;
  readonly page_title?: string | null;
  readonly captured_text?: string | null;
  readonly context_sentence?: string | null;
  readonly captured_at?: string;
}

export interface ReviewHistoryEvent {
  readonly reviewed_at: string;
  readonly rating: number;
  readonly next_state?: string;
  readonly next_due_at?: string;
}

export interface LearningCard {
  readonly card_id: string;
  readonly card_type: string;
  readonly state?: string;
  readonly introduced_at?: string | null;
  readonly due_at?: string | null;
  readonly last_review_at?: string | null;
  readonly difficulty?: number | null;
  readonly stability?: number | null;
  readonly repetitions?: number;
  readonly lapses?: number;
  readonly history?: readonly ReviewHistoryEvent[];
}

export interface VocabularyDetail {
  readonly id: string;
  readonly item: {
    readonly id: string;
    readonly display_text?: string;
    readonly item_type?: string;
    readonly language?: string;
    readonly pronunciations?: readonly Pronunciation[];
  };
  readonly translation_language?: string;
  readonly meanings: readonly Meaning[];
  readonly custom_meaning?: string | null;
  readonly personal_note?: string | null;
  readonly status: "ACTIVE" | "ARCHIVED" | string;
  readonly favorite: boolean;
  /** Optimistic-concurrency token: send it back with every PATCH. */
  readonly version: number;
  readonly tags: readonly string[];
  readonly contexts: readonly CaptureContext[];
  readonly enrichment?: { readonly status?: string };
  readonly learning?: { readonly cards?: readonly LearningCard[] };
}

export interface VocabularyPatch {
  readonly favorite?: boolean;
  readonly status?: "ACTIVE" | "ARCHIVED";
  readonly custom_meaning?: string;
  readonly personal_note?: string;
  readonly tags?: readonly string[];
}

export interface MeaningSelection {
  readonly id: string;
  readonly selected: boolean;
  readonly is_primary: boolean;
}

const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
const list = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
const id = (value: string) => encodeURIComponent(value);

export async function searchLibrary(api: ApiClient, query: LibraryQuery): Promise<LibraryPage> {
  const params = new URLSearchParams();
  if (query.query) params.set("q", query.query);
  params.set("status", query.status ?? "ACTIVE");
  if (query.learningState) params.set("learning_state", query.learningState);
  if (query.favorite) params.set("favorite", "true");
  params.set("sort", query.sort ?? "recent");
  params.set("limit", String(query.limit ?? 50));
  if (query.cursor) params.set("cursor", query.cursor);
  else params.set("offset", "0");
  const data = record(await api.request(`/v1/library?${params.toString()}`));
  return {
    items: list<LibraryItem>(data.items),
    total: Number(data.total) || 0,
    nextCursor: typeof data.next_cursor === "string" ? data.next_cursor : "",
  };
}

export async function getVocabularyDetail(api: ApiClient, vocabularyId: string): Promise<VocabularyDetail> {
  const data = record(await api.request(`/v1/vocabulary/${id(vocabularyId)}`));
  return {
    ...(data as unknown as VocabularyDetail),
    item: record(data.item) as VocabularyDetail["item"],
    meanings: list<Meaning>(data.meanings),
    tags: list<string>(data.tags),
    contexts: list<CaptureContext>(data.contexts),
    favorite: data.favorite === true,
    version: Number(data.version) || 0,
  };
}

/** PATCH with the detail's `version`; a stale version fails with VOCAB_LIBRARY_CONFLICT (409). */
export async function updateVocabulary(api: ApiClient, vocabularyId: string, version: number, patch: VocabularyPatch) {
  return api.request(`/v1/vocabulary/${id(vocabularyId)}`, {
    method: "PATCH",
    body: JSON.stringify({ version, ...patch }),
  });
}

export async function retryEnrichment(api: ApiClient, vocabularyId: string) {
  return api.request(`/v1/vocabulary/${id(vocabularyId)}/enrich`, { method: "POST" });
}

export async function selectMeanings(api: ApiClient, vocabularyId: string, meanings: readonly MeaningSelection[]) {
  return api.request(`/v1/vocabulary/${id(vocabularyId)}/meanings`, {
    method: "PATCH",
    body: JSON.stringify({ meanings }),
  });
}

export async function recordPracticeEvent(api: ApiClient, event: PracticeEvent) {
  return api.request("/v1/practice/events", { method: "POST", body: JSON.stringify(event) });
}
