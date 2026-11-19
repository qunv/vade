// Platform-neutral port of the extension service worker's `review.*` handlers:
// the study-session state machine, the durable review outbox and the API.
import type { ApiClient } from "../api/client";
import { getDueReviews, getReviewPreviews, getStudyQueue, sendReview } from "../api/vade";
import type { StorageArea } from "../storage-area";
import { buildReviewSubmission, type ReviewCard, type ReviewSchedulePoint } from "./review";
import { enqueueReview, flushReviewOutbox, getReviewOutboxStatus } from "./review-outbox";
import { createStudySessionController, type StudySessionStatus, type StudySummary, type StudyCard } from "./session";

export interface AnswerResult {
  /** The answer is stored locally and will sync later. */
  queued: boolean;
  /** The server permanently rejected the answer. */
  failed: boolean;
  /** Another device changed this card first; the server state wins. */
  conflict: boolean;
  /** The server's resulting schedule, when it was applied online. */
  review: ReviewSchedulePoint | null;
  sessionCompleted: boolean;
  session: StudySessionStatus;
}

export interface StudyService {
  current(): Promise<ReviewCard | null>;
  status(): Promise<StudySessionStatus>;
  peek(): Promise<StudySessionStatus | null>;
  summary(): Promise<StudySummary | null>;
  reset(): Promise<StudySessionStatus>;
  /** Starts a review-only session from the cards due now (Today's "Start reviews"). */
  startDue(): Promise<StudySessionStatus>;
  previews(cardId: string): Promise<ReviewSchedulePoint[]>;
  answer(
    rating: number,
    durationMs: number,
    responseData?: { hint_used?: boolean; first_exposure?: boolean },
  ): Promise<AnswerResult>;
  /** Sends queued answers, e.g. after reconnecting. */
  flush(): Promise<{ pending: number; failed: number }>;
  outboxStatus(): Promise<{ pending: number; failed: number }>;
}

export function createStudyService({
  api,
  sessionStorage,
  outboxStorage,
  installationId = null,
}: {
  api: ApiClient;
  sessionStorage: StorageArea;
  outboxStorage: StorageArea;
  installationId?: string | null;
}): StudyService {
  const sessions = createStudySessionController({
    storage: sessionStorage,
    authStatus: async () => ({ authenticated: true }),
    getStudyQueue: (limit) => getStudyQueue(api, limit),
  });
  const flushOutbox = () => flushReviewOutbox((cardId, payload) => sendReview(api, cardId, payload), outboxStorage);
  const asCard = (card: StudyCard | null) => card as ReviewCard | null;

  return {
    current: async () => asCard(await sessions.current()),
    status: () => sessions.status(),
    peek: () => sessions.peek(),
    summary: () => sessions.summary(),
    reset: () => sessions.reset(),
    async startDue() {
      const cards = await getDueReviews(api, 30);
      return sessions.start(cards, { dueCount: cards.length, newAvailable: 0 }, "due");
    },
    previews: (cardId) => getReviewPreviews(api, cardId),
    async answer(rating, durationMs, responseData = {}) {
      const card = asCard(await sessions.current());
      if (!card) throw new Error("No study card is available");
      const submission = buildReviewSubmission(card, rating, { installationId, durationMs, responseData });
      // Durable before network: an answer given offline is never lost.
      await enqueueReview(submission, outboxStorage);
      const outbox = await flushOutbox();
      const applied = outbox.results.find((item) => item.clientReviewId === submission.clientReviewId)?.result ?? null;
      const session = await sessions.advance(rating, durationMs, responseData);
      return {
        queued: outbox.pending > 0,
        failed: outbox.failed > 0,
        conflict: outbox.conflicts > 0,
        review: applied,
        sessionCompleted: session.completed,
        session: session.status,
      };
    },
    async flush() {
      const { pending, failed } = await flushOutbox();
      return { pending, failed };
    },
    outboxStatus: () => getReviewOutboxStatus(outboxStorage),
  };
}
