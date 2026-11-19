import { describe, expect, it } from "vitest";
import {
  createStudySessionController,
  emptyStudyStats,
  studySessionStatus,
  type StudyCard,
  type StudySession,
  type StudySessionStorage,
} from "./session";
import { STUDY_STORAGE as STORAGE } from "./storage-keys";

interface MemoryStorage extends StudySessionStorage {
  state: Record<string, unknown>;
}

function memoryStorage(initial: Record<string, unknown> = {}): MemoryStorage {
  const state: Record<string, unknown> = structuredClone(initial);
  return {
    state,
    async get(keys) {
      const names = Array.isArray(keys) ? keys : [keys];
      return Object.fromEntries(names.filter((key) => key in state).map((key) => [key, structuredClone(state[key])]));
    },
    async set(values) {
      Object.assign(state, structuredClone(values));
    },
    async remove(keys) {
      for (const key of Array.isArray(keys) ? keys : [keys]) Reflect.deleteProperty(state, key);
    },
  };
}

describe("study session", () => {
  it("study session snapshots a bounded queue and advances deterministically", async () => {
    const storage = memoryStorage();
    let queueCalls = 0;
    let clock = 1000;
    const controller = createStudySessionController({
      storage,
      authStatus: async () => ({ authenticated: true }),
      getStudyQueue: async (limit) => {
        queueCalls += 1;
        expect(limit).toBe(30);
        return {
          items: [
            { card_id: "a", is_new: true },
            { card_id: "b", is_new: false },
          ],
          dueCount: 1,
          newAvailable: 1,
        };
      },
      now: () => clock,
    });

    expect((await controller.current())?.card_id).toBe("a");
    expect(queueCalls).toBe(1);
    expect(await controller.status()).toStrictEqual({
      index: 0,
      total: 2,
      current: 1,
      remaining: 2,
      dueCount: 1,
      newAvailable: 1,
      stats: emptyStudyStats(),
      completed: false,
      source: "study",
    });

    const first = await controller.advance(3, 750, { hint_used: true });
    expect(first.completed).toBe(false);
    expect(first.status.stats.good).toBe(1);
    expect(first.status.stats.newIntroduced).toBe(1);
    expect(first.status.stats.hintsUsed).toBe(1);
    expect((storage.state[STORAGE.ACTIVE_REVIEW_CARD] as StudyCard).card_id).toBe("b");

    clock = 2000;
    const second = await controller.advance(1, 250, {});
    expect(second.completed).toBe(true);
    expect(storage.state[STORAGE.ACTIVE_STUDY_SESSION]).toBeUndefined();
    expect(storage.state[STORAGE.ACTIVE_REVIEW_CARD]).toBeUndefined();
    expect(await controller.summary()).toStrictEqual({
      answered: 2,
      again: 1,
      hard: 0,
      good: 1,
      easy: 0,
      hintsUsed: 1,
      newIntroduced: 1,
      durationMs: 1000,
      total: 2,
      startedAt: 1000,
      completedAt: 2000,
    });
  });

  it("peeking at the study session is non-mutating and only reports a real active session", async () => {
    const storage = memoryStorage();
    let queueCalls = 0;
    const controller = createStudySessionController({
      storage,
      authStatus: async () => ({ authenticated: true }),
      getStudyQueue: async () => {
        queueCalls += 1;
        return { items: [{ card_id: "a", is_new: false }], dueCount: 1, newAvailable: 0 };
      },
    });
    expect(await controller.peek()).toBe(null);
    expect(queueCalls, "Today must not create a study session just to inspect continuity").toBe(0);
    await controller.start(
      [
        { card_id: "a", is_new: false },
        { card_id: "b", is_new: true },
      ],
      { dueCount: 1, newAvailable: 1 },
    );
    expect(await controller.peek()).toStrictEqual({
      index: 0,
      total: 2,
      current: 1,
      remaining: 2,
      dueCount: 1,
      newAvailable: 1,
      stats: emptyStudyStats(),
      completed: false,
      source: "study",
    });
  });

  it("unauthenticated study session never fetches the server queue", async () => {
    const storage = memoryStorage();
    const controller = createStudySessionController({
      storage,
      authStatus: async () => ({ authenticated: false }),
      getStudyQueue: async () => {
        throw new Error("queue should not be called");
      },
    });
    expect(await controller.current()).toBe(null);
    expect((await controller.status()).total).toBe(0);
  });

  it("study session status tolerates partial persisted state", () => {
    expect(studySessionStatus({ cards: [{}], index: 1 })).toStrictEqual({
      index: 1,
      total: 1,
      current: 1,
      remaining: 0,
      dueCount: 0,
      newAvailable: 0,
      stats: emptyStudyStats(),
      completed: true,
      source: "study",
    });
  });

  it("notification session replaces a stale empty study snapshot", async () => {
    const stale: StudySession = {
      cards: [],
      index: 0,
      startedAt: 1,
      source: "study",
      dueCount: 0,
      newAvailable: 0,
      stats: emptyStudyStats(),
    };
    const storage = memoryStorage({ [STORAGE.ACTIVE_STUDY_SESSION]: stale });
    const controller = createStudySessionController({
      storage,
      authStatus: async () => ({ authenticated: true }),
      getStudyQueue: async () => {
        throw new Error("notification seed must not fetch the mixed study queue");
      },
      now: () => 2000,
    });
    const due = { card_id: "due-from-notification", is_new: false, schedule_version: 4 };
    const seeded = await controller.start([due], { dueCount: 1, newAvailable: 0 }, "notification");
    expect(seeded.source).toBe("notification");
    expect(seeded.total).toBe(1);
    expect((await controller.current())?.card_id).toBe(due.card_id);
    expect((storage.state[STORAGE.ACTIVE_REVIEW_CARD] as StudyCard).card_id).toBe(due.card_id);
    expect((storage.state[STORAGE.ACTIVE_STUDY_SESSION] as StudySession).cards[0]?.card_id).toBe(due.card_id);
  });

  it("ordinary empty study snapshot refreshes when cards later become available", async () => {
    const stale: StudySession = {
      cards: [],
      index: 0,
      startedAt: 1,
      source: "study",
      dueCount: 0,
      newAvailable: 0,
      stats: emptyStudyStats(),
    };
    const storage = memoryStorage({ [STORAGE.ACTIVE_STUDY_SESSION]: stale });
    let queueCalls = 0;
    const controller = createStudySessionController({
      storage,
      authStatus: async () => ({ authenticated: true }),
      getStudyQueue: async () => {
        queueCalls += 1;
        return { items: [{ card_id: "newly-due", is_new: false }], dueCount: 1, newAvailable: 0 };
      },
      now: () => 3000,
    });
    expect((await controller.current())?.card_id).toBe("newly-due");
    expect(queueCalls).toBe(1);
  });
});
