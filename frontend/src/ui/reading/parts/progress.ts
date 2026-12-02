import type { ReadingArticle } from "../../../core/reading/reading-ui";
import { readingSavedExpressionIDs } from "../../../core/reading/reading-ui";

/** Per-digest-date UI state: which articles were opened/read and which expressions were saved. */
export interface ReadingProgress {
  readonly opened: readonly string[];
  readonly read: readonly string[];
  readonly saved: Readonly<Record<string, readonly string[]>>;
}

export type ArticleState = "new" | "opened" | "read";

const EMPTY: ReadingProgress = { opened: [], read: [], saved: {} };

const storageKey = (date: string | undefined) => `vade.reading.${date ?? "undated"}`;

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

/** sessionStorage can be unavailable or hold garbage: fall back to an empty state. */
export function loadProgress(date: string | undefined, userId: string | null): ReadingProgress {
  try {
    const raw: unknown = JSON.parse(window.sessionStorage.getItem(storageKey(date)) ?? "null");
    if (typeof raw !== "object" || raw === null) return EMPTY;
    const record = raw as Record<string, unknown>;
    // Older "saved" receipts also included captures still in the outbox.
    const saved: Record<string, string[]> = {};
    if (record.savedBy === userId && typeof record.confirmedSaved === "object" && record.confirmedSaved !== null) {
      for (const [id, ids] of Object.entries(record.confirmedSaved)) saved[id] = strings(ids);
    }
    return { opened: strings(record.opened), read: strings(record.read), saved };
  } catch {
    return EMPTY;
  }
}

export function saveProgress(date: string | undefined, progress: ReadingProgress, userId: string | null): void {
  try {
    window.sessionStorage.setItem(
      storageKey(date),
      JSON.stringify({ opened: progress.opened, read: progress.read, confirmedSaved: progress.saved, savedBy: userId }),
    );
  } catch {
    // Storage is a convenience only.
  }
}

export const articleID = (article: ReadingArticle): string => String(article.id ?? "");

export function articleState(progress: ReadingProgress, id: string): ArticleState {
  if (progress.read.includes(id)) return "read";
  return progress.opened.includes(id) ? "opened" : "new";
}

/** Expressions already in the Library: reported by the server or saved from this screen. */
export function savedExpressionIDs(article: ReadingArticle, progress: ReadingProgress): Set<string> {
  return new Set([...readingSavedExpressionIDs(article), ...(progress.saved[articleID(article)] ?? [])]);
}

export const readingTopicLabel = (topic: string | undefined): string => {
  const value = String(topic ?? "").trim();
  return !value || value.toLocaleLowerCase() === "latest" ? "" : value;
};

/** Capabilities absent means everything is allowed. */
export function hasCapability(article: ReadingArticle, capability: string): boolean {
  return Array.isArray(article.capabilities) ? article.capabilities.includes(capability) : true;
}
