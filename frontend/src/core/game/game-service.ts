import type { ApiClient } from "../api/client";
import { recordPracticeEvent, searchLibrary } from "../api/library";
import { getDueReviews, getPracticeMistakes, getStudyQueue, sendReview } from "../api/vade";
import { practiceEvent } from "../learning/signals";
import type { StorageArea } from "../storage-area";
import { buildReviewSubmission, type ReviewSubmission } from "../study/review";
import { enqueueReviews, flushReviewOutbox, pendingReviewCards } from "../study/review-outbox";
import { createStudySessionController, removeUpcomingStudyCards } from "../study/session";
import {
  GAME_LIMIT,
  WAVE_SIZE,
  composeWaves,
  finalRating,
  practiceCorrect,
  recallKey,
  type GameItem,
  type GameResult,
} from "./game";

export interface WaveReceipt {
  applied: number;
  introduced?: number;
  pending: number;
  failed: number;
  conflicts: number;
  dueDates: string[];
  practiceFailed: number;
}

const DRAFT = "paperPlane:draft:v1";
const JOURNAL = "paperPlane:saved:v1";

interface Journal {
  receipts: Record<string, WaveReceipt>;
  practice: Record<string, "sent" | "unconfirmed">;
}

export function createGameService(api: ApiClient, session: StorageArea, outbox: StorageArea) {
  const study = createStudySessionController({
    storage: session,
    authStatus: async () => ({ authenticated: true }),
    getStudyQueue: (limit) => getStudyQueue(api, limit),
  });
  const send = (cardId: string, payload: ReviewSubmission["payload"]) => sendReview(api, cardId, payload);
  // A reconnect and a Save click may land in the same tick. Keep their receipts and POSTs in order.
  let tail: Promise<unknown> = Promise.resolve();
  function serial<T>(work: () => Promise<T>) {
    const promise = tail.then(work, work);
    tail = promise.catch(() => undefined);
    return promise;
  }
  const flush = () => serial(() => flushReviewOutbox(send, outbox));

  async function save(items: readonly GameItem[], results: readonly GameResult[]): Promise<WaveReceipt> {
    const journal = ((await session.get(JOURNAL))[JOURNAL] as Journal | undefined) ?? { receipts: {}, practice: {} };
    const waveKey = results.map((r) => r.clientReviewId).join(",");
    const previous = journal.receipts[waveKey];
    if (previous) return previous;
    const reviews: ReviewSubmission[] = [];
    const firstReviews = new Set<string>();
    const practice = [];
    for (const result of results) {
      const item = items.find((candidate) => candidate.id === result.itemId);
      if (!item) throw new Error("Game result has no matching target");
      const rating = finalRating(item, result);
      if (rating !== null && item.cardId && item.scheduleVersion) {
        const meaningReview = item.grading === "new" ? result.meaningReview : undefined;
        if (meaningReview) firstReviews.add(result.clientReviewId);
        reviews.push(
          buildReviewSubmission({ card_id: item.cardId, schedule_version: item.scheduleVersion }, rating, {
            clientReviewId: result.clientReviewId,
            reviewedAt: meaningReview?.reviewedAt ?? result.answeredAt,
            durationMs: meaningReview ? undefined : Math.min(result.durationMs, 3600000),
            responseData: {
              mode: "game",
              game: "paper-plane",
              v: 2,
              ...(meaningReview
                ? { prompt_kind: "first-meaning-recall", self_assessed: true }
                : {
                    keys: result.keys,
                    misses: result.misses,
                    hint_level: result.hintLevel,
                    outcome: result.outcome,
                    auto_rating: finalRating(item, { ...result, override: undefined }),
                    override: result.override,
                  }),
            },
          }),
        );
      } else {
        const correct = practiceCorrect(item, result);
        if (correct !== null)
          practice.push({
            result,
            event: {
              ...practiceEvent({
                domain: "VOCABULARY",
                activity: "game_paper_plane",
                targetKey: recallKey(item.term),
                correct,
                durationMS: result.durationMs,
              }),
              occurred_at: result.answeredAt,
            },
          });
      }
    }
    await enqueueReviews(reviews, outbox);
    await removeUpcomingStudyCards(session, new Set(reviews.map((r) => r.cardId)));
    const batch = await flushReviewOutbox(send, outbox, new Set(reviews.map((review) => review.clientReviewId)));
    let practiceFailed = 0;
    for (const { result, event } of practice) {
      const id = result.clientReviewId;
      if (!journal.practice[id]) {
        // PracticeEvent has no server idempotency key. If the tab closes after POST,
        // replaying the draft must not count a second attempt against Mistakes.
        journal.practice[id] = "unconfirmed";
        await session.set({ [JOURNAL]: journal });
        try {
          await recordPracticeEvent(api, event);
          journal.practice[id] = "sent";
        } catch {
          // Keep the result unconfirmed and report it separately from scheduled reviews.
        }
        await session.set({ [JOURNAL]: journal });
      }
      if (journal.practice[id] !== "sent") practiceFailed++;
    }
    const receipt: WaveReceipt = {
      applied: batch.sent,
      ...(firstReviews.size > 0 && {
        introduced: batch.results.filter(({ clientReviewId }) => firstReviews.has(clientReviewId)).length,
      }),
      pending: batch.pending,
      failed: batch.failed,
      conflicts: batch.conflicts,
      dueDates: batch.results.flatMap(({ result }) => (result.due_at ? [result.due_at] : [])),
      practiceFailed,
    };
    journal.receipts[waveKey] = receipt;
    await session.set({ [JOURNAL]: journal });
    return receipt;
  }
  return {
    async loadWaves() {
      await flush();
      const [queue, pending] = await Promise.all([getStudyQueue(api, GAME_LIMIT), pendingReviewCards(outbox)]);
      const cards = queue.items.filter((card) => !pending.has(card.card_id));
      const primary = composeWaves(cards.filter((card) => !card.is_new));
      if (primary.flat().length === GAME_LIMIT || (primary.length && primary.at(-1)?.length === WAVE_SIZE))
        return primary;
      const [library, mistakes] = await Promise.all([
        searchLibrary(api, { sort: "due", limit: 100 }).catch((error) => {
          if (!composeWaves(cards).length) throw error;
          return { items: [] };
        }),
        getPracticeMistakes(api, 100, "VOCABULARY").catch(() => []),
      ]);
      return composeWaves(cards, library.items, mistakes);
    },
    async readDraft<T>() {
      return ((await session.get(DRAFT))[DRAFT] as T | undefined) ?? null;
    },
    writeDraft<T>(draft: T) {
      return session.set({ [DRAFT]: draft });
    },
    clearDraft() {
      return serial(() => session.remove([DRAFT, JOURNAL]));
    },
    saveWave: (items: readonly GameItem[], results: readonly GameResult[]) => serial(() => save(items, results)),
    flush,
    async startStudy(cardIds: readonly string[]) {
      const wanted = new Set(cardIds);
      if (!wanted.size) return 0;
      const [due, pending] = await Promise.all([getDueReviews(api, 100), pendingReviewCards(outbox)]);
      const remaining = due.filter((card) => wanted.has(card.card_id) && !pending.has(card.card_id));
      if (remaining.length)
        await study.start(remaining, { dueCount: remaining.length, newAvailable: 0 }, "paper-plane");
      return remaining.length;
    },
  };
}

export type GameService = ReturnType<typeof createGameService>;
