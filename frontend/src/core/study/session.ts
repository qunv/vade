import { STUDY_STORAGE } from "./storage-keys";

export interface StudyCard {
  readonly card_id?: string;
  readonly is_new?: boolean;
  readonly schedule_version?: number;
  readonly [field: string]: unknown;
}

export interface StudyStats {
  answered: number;
  again: number;
  hard: number;
  good: number;
  easy: number;
  hintsUsed: number;
  newIntroduced: number;
  durationMs: number;
}

export interface StudySession {
  cards: StudyCard[];
  index: number;
  startedAt: number;
  source: string;
  dueCount: number;
  newAvailable: number;
  stats: StudyStats;
}

export interface StudySummary extends StudyStats {
  total: number;
  startedAt: number;
  completedAt: number;
}

export interface StudySessionStatus {
  index: number;
  total: number;
  current: number;
  remaining: number;
  dueCount: number;
  newAvailable: number;
  stats: StudyStats;
  completed: boolean;
  source: string;
}

export interface StudyCounts {
  readonly dueCount?: number;
  readonly newAvailable?: number;
}

export interface StudyQueue extends StudyCounts {
  readonly items?: StudyCard[];
}

/** Key/value store (e.g. `chrome.storage.local` or an in-memory fake) the controller persists into. */
export interface StudySessionStorage {
  get(keys: string | string[]): Promise<Record<string, unknown>>;
  set(values: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

export interface StudySessionControllerDeps {
  readonly storage: StudySessionStorage;
  readonly authStatus: () => Promise<{ readonly authenticated: boolean }>;
  readonly getStudyQueue: (limit: number) => Promise<StudyQueue>;
  readonly now?: () => number;
}

export interface StudyAdvanceResult {
  completed: boolean;
  status: StudySessionStatus;
}

export interface StudySessionController {
  start(cards: StudyCard[], counts?: StudyCounts, source?: string): Promise<StudySessionStatus>;
  current(): Promise<StudyCard | null>;
  status(): Promise<StudySessionStatus>;
  peek(): Promise<StudySessionStatus | null>;
  advance(rating: number, durationMs: number, responseData?: { hint_used?: boolean }): Promise<StudyAdvanceResult>;
  summary(): Promise<StudySummary | null>;
  reset(): Promise<StudySessionStatus>;
}

const RATING_KEYS = ["again", "hard", "good", "easy"] as const;

const STORAGE = STUDY_STORAGE;

export function createStudySessionController({
  storage,
  authStatus,
  getStudyQueue,
  now = () => Date.now(),
}: StudySessionControllerDeps): StudySessionController {
  if (
    !storage ||
    typeof storage.get !== "function" ||
    typeof storage.set !== "function" ||
    typeof storage.remove !== "function"
  ) {
    throw new TypeError("study session storage is required");
  }
  if (typeof authStatus !== "function" || typeof getStudyQueue !== "function") {
    throw new TypeError("study session auth and queue dependencies are required");
  }

  async function ensure(): Promise<StudySession> {
    const stored = await storage.get(STORAGE.ACTIVE_STUDY_SESSION);
    // Persisted state is untrusted; the checks below tolerate partial or stale snapshots.
    const existing = stored[STORAGE.ACTIVE_STUDY_SESSION] as StudySession | undefined;
    const existingCards = Array.isArray(existing?.cards) ? existing.cards : [];
    const existingIndex = Math.max(0, Number(existing?.index || 0));
    const notificationSession = String(existing?.source || "").startsWith("notification");
    if (existing && (notificationSession || existingIndex < existingCards.length)) return existing;
    const status = await authStatus();
    if (!status.authenticated) return newSession([], {}, now());
    const queue = await getStudyQueue(30);
    const session = newSession(
      queue.items || [],
      {
        dueCount: queue.dueCount,
        newAvailable: queue.newAvailable,
      },
      now(),
      "study",
    );
    await storage.set({ [STORAGE.ACTIVE_STUDY_SESSION]: session });
    return session;
  }

  async function start(cards: StudyCard[], counts: StudyCounts = {}, source = "study"): Promise<StudySessionStatus> {
    const session = newSession(cards, counts, now(), source);
    const values: Record<string, unknown> = { [STORAGE.ACTIVE_STUDY_SESSION]: session };
    if (session.cards[0]) values[STORAGE.ACTIVE_REVIEW_CARD] = session.cards[0];
    await storage.set(values);
    if (!session.cards[0]) await storage.remove(STORAGE.ACTIVE_REVIEW_CARD);
    await storage.remove(STORAGE.LAST_STUDY_SUMMARY);
    return studySessionStatus(session);
  }

  async function current(): Promise<StudyCard | null> {
    const session = await ensure();
    const card = session.cards[session.index] || null;
    if (card) await storage.set({ [STORAGE.ACTIVE_REVIEW_CARD]: card });
    else await storage.remove(STORAGE.ACTIVE_REVIEW_CARD);
    return card;
  }

  async function status(): Promise<StudySessionStatus> {
    return studySessionStatus(await ensure());
  }

  async function peek(): Promise<StudySessionStatus | null> {
    const stored = await storage.get(STORAGE.ACTIVE_STUDY_SESSION);
    const session = stored[STORAGE.ACTIVE_STUDY_SESSION] as StudySession | undefined;
    const cards = Array.isArray(session?.cards) ? session.cards : [];
    const index = Math.max(0, Number(session?.index || 0));
    if (!session || cards.length === 0 || index >= cards.length) return null;
    return studySessionStatus(session);
  }

  async function advance(
    rating: number,
    durationMs: number,
    responseData: { hint_used?: boolean } = {},
  ): Promise<StudyAdvanceResult> {
    const session = await ensure();
    const card = session.cards[session.index] || null;
    if (!card) return { completed: true, status: studySessionStatus(session) };
    const key = RATING_KEYS[Number(rating) - 1];
    if (key) session.stats[key] += 1;
    session.stats.answered += 1;
    session.stats.durationMs += Math.max(0, Number(durationMs) || 0);
    if (card.is_new) session.stats.newIntroduced += 1;
    if (responseData?.hint_used) session.stats.hintsUsed += 1;
    session.index += 1;

    const completed = session.index >= session.cards.length;
    if (completed) {
      const summary: StudySummary = {
        ...session.stats,
        total: session.cards.length,
        startedAt: session.startedAt,
        completedAt: now(),
      };
      await storage.set({ [STORAGE.LAST_STUDY_SUMMARY]: summary });
      await storage.remove([STORAGE.ACTIVE_STUDY_SESSION, STORAGE.ACTIVE_REVIEW_CARD]);
      return { completed: true, status: { ...studySessionStatus(session), completed: true } };
    }

    await storage.set({
      [STORAGE.ACTIVE_STUDY_SESSION]: session,
      [STORAGE.ACTIVE_REVIEW_CARD]: session.cards[session.index],
    });
    return { completed: false, status: studySessionStatus(session) };
  }

  async function summary(): Promise<StudySummary | null> {
    const stored = await storage.get(STORAGE.LAST_STUDY_SUMMARY);
    return (stored[STORAGE.LAST_STUDY_SUMMARY] as StudySummary | undefined) || null;
  }

  async function reset(): Promise<StudySessionStatus> {
    await storage.remove([STORAGE.ACTIVE_STUDY_SESSION, STORAGE.ACTIVE_REVIEW_CARD, STORAGE.LAST_STUDY_SUMMARY]);
    return status();
  }

  return { start, current, status, peek, advance, summary, reset };
}

/** Drop cards handled by another study mode from the unplayed part of this tab's session. */
export async function removeUpcomingStudyCards(storage: StudySessionStorage, cardIds: ReadonlySet<string>) {
  if (!cardIds.size) return;
  const stored = (await storage.get(STORAGE.ACTIVE_STUDY_SESSION))[STORAGE.ACTIVE_STUDY_SESSION] as
    StudySession | undefined;
  if (!Array.isArray(stored?.cards)) return;
  const cards = stored.cards.filter((card, index) => index < stored.index || !cardIds.has(card.card_id ?? ""));
  if (cards.length === stored.cards.length) return;
  const next = cards[stored.index];
  if (!next) {
    await storage.remove([STORAGE.ACTIVE_STUDY_SESSION, STORAGE.ACTIVE_REVIEW_CARD]);
    return;
  }
  await storage.set({
    [STORAGE.ACTIVE_STUDY_SESSION]: {
      ...stored,
      cards,
      dueCount: Math.max(0, stored.dueCount - (stored.cards.length - cards.length)),
    },
    [STORAGE.ACTIVE_REVIEW_CARD]: next,
  });
}

export function studySessionStatus(session?: Partial<StudySession> | null): StudySessionStatus {
  const cards = Array.isArray(session?.cards) ? session.cards : [];
  const index = Math.max(0, Number(session?.index || 0));
  return {
    index,
    total: cards.length,
    current: Math.min(index + 1, cards.length),
    remaining: Math.max(0, cards.length - index),
    dueCount: Number(session?.dueCount || 0),
    newAvailable: Number(session?.newAvailable || 0),
    stats: session?.stats || emptyStudyStats(),
    completed: cards.length > 0 && index >= cards.length,
    source: String(session?.source || "study"),
  };
}

export function emptyStudyStats(): StudyStats {
  return { answered: 0, again: 0, hard: 0, good: 0, easy: 0, hintsUsed: 0, newIntroduced: 0, durationMs: 0 };
}

function newSession(cards: StudyCard[], counts: StudyCounts, startedAt: number, source = "study"): StudySession {
  return {
    cards: Array.isArray(cards) ? cards : [],
    index: 0,
    startedAt,
    source,
    dueCount: Number(counts?.dueCount || 0),
    newAvailable: Number(counts?.newAvailable || 0),
    stats: emptyStudyStats(),
  };
}
