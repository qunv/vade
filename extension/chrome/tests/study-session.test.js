import test from "node:test";
import assert from "node:assert/strict";
import { createStudySessionController, emptyStudyStats, studySessionStatus } from "../lib/study-session.js";
import { STORAGE } from "../lib/constants.js";

function memoryStorage(initial = {}) {
  const state = structuredClone(initial);
  return {
    state,
    async get(keys) {
      const names = Array.isArray(keys) ? keys : [keys];
      return Object.fromEntries(names.filter((key) => key in state).map((key) => [key, structuredClone(state[key])]));
    },
    async set(values) { Object.assign(state, structuredClone(values)); },
    async remove(keys) { for (const key of Array.isArray(keys) ? keys : [keys]) delete state[key]; }
  };
}

test("study session snapshots a bounded queue and advances deterministically", async () => {
  const storage = memoryStorage();
  let queueCalls = 0;
  let clock = 1000;
  const controller = createStudySessionController({
    storage,
    authStatus: async () => ({ authenticated: true }),
    getStudyQueue: async (limit) => {
      queueCalls += 1;
      assert.equal(limit, 30);
      return { items: [{ card_id: "a", is_new: true }, { card_id: "b", is_new: false }], dueCount: 1, newAvailable: 1 };
    },
    now: () => clock
  });

  assert.equal((await controller.current()).card_id, "a");
  assert.equal(queueCalls, 1);
  assert.deepEqual(await controller.status(), {
    index: 0, total: 2, current: 1, remaining: 2, dueCount: 1, newAvailable: 1,
    stats: emptyStudyStats(), completed: false, source: "study"
  });

  const first = await controller.advance(3, 750, { hint_used: true });
  assert.equal(first.completed, false);
  assert.equal(first.status.stats.good, 1);
  assert.equal(first.status.stats.newIntroduced, 1);
  assert.equal(first.status.stats.hintsUsed, 1);
  assert.equal(storage.state[STORAGE.ACTIVE_REVIEW_CARD].card_id, "b");

  clock = 2000;
  const second = await controller.advance(1, 250, {});
  assert.equal(second.completed, true);
  assert.equal(storage.state[STORAGE.ACTIVE_STUDY_SESSION], undefined);
  assert.equal(storage.state[STORAGE.ACTIVE_REVIEW_CARD], undefined);
  assert.deepEqual(await controller.summary(), {
    answered: 2, again: 1, hard: 0, good: 1, easy: 0, hintsUsed: 1, newIntroduced: 1,
    durationMs: 1000, total: 2, startedAt: 1000, completedAt: 2000
  });
});

test("peeking at the study session is non-mutating and only reports a real active session", async () => {
  const storage = memoryStorage();
  let queueCalls = 0;
  const controller = createStudySessionController({
    storage,
    authStatus: async () => ({ authenticated: true }),
    getStudyQueue: async () => {
      queueCalls += 1;
      return { items: [{ card_id: "a", is_new: false }], dueCount: 1, newAvailable: 0 };
    }
  });
  assert.equal(await controller.peek(), null);
  assert.equal(queueCalls, 0, "Today must not create a study session just to inspect continuity");
  await controller.start([{ card_id: "a", is_new: false }, { card_id: "b", is_new: true }], { dueCount: 1, newAvailable: 1 });
  assert.deepEqual(await controller.peek(), {
    index: 0, total: 2, current: 1, remaining: 2, dueCount: 1, newAvailable: 1,
    stats: emptyStudyStats(), completed: false, source: "study"
  });
});

test("unauthenticated study session never fetches the server queue", async () => {
  const storage = memoryStorage();
  const controller = createStudySessionController({
    storage,
    authStatus: async () => ({ authenticated: false }),
    getStudyQueue: async () => { throw new Error("queue should not be called"); }
  });
  assert.equal(await controller.current(), null);
  assert.equal((await controller.status()).total, 0);
});

test("study session status tolerates partial persisted state", () => {
  assert.deepEqual(studySessionStatus({ cards: [{}], index: 1 }), {
    index: 1, total: 1, current: 1, remaining: 0, dueCount: 0, newAvailable: 0,
    stats: emptyStudyStats(), completed: true, source: "study"
  });
});


test("notification session replaces a stale empty study snapshot", async () => {
  const storage = memoryStorage({
    [STORAGE.ACTIVE_STUDY_SESSION]: { cards: [], index: 0, startedAt: 1, source: "study", dueCount: 0, newAvailable: 0, stats: emptyStudyStats() }
  });
  const controller = createStudySessionController({
    storage,
    authStatus: async () => ({ authenticated: true }),
    getStudyQueue: async () => { throw new Error("notification seed must not fetch the mixed study queue"); },
    now: () => 2000
  });
  const due = { card_id: "due-from-notification", is_new: false, schedule_version: 4 };
  const seeded = await controller.start([due], { dueCount: 1, newAvailable: 0 }, "notification");
  assert.equal(seeded.source, "notification");
  assert.equal(seeded.total, 1);
  assert.equal((await controller.current()).card_id, due.card_id);
  assert.equal(storage.state[STORAGE.ACTIVE_REVIEW_CARD].card_id, due.card_id);
  assert.equal(storage.state[STORAGE.ACTIVE_STUDY_SESSION].cards[0].card_id, due.card_id);
});


test("ordinary empty study snapshot refreshes when cards later become available", async () => {
  const storage = memoryStorage({
    [STORAGE.ACTIVE_STUDY_SESSION]: { cards: [], index: 0, startedAt: 1, source: "study", dueCount: 0, newAvailable: 0, stats: emptyStudyStats() }
  });
  let queueCalls = 0;
  const controller = createStudySessionController({
    storage,
    authStatus: async () => ({ authenticated: true }),
    getStudyQueue: async () => {
      queueCalls += 1;
      return { items: [{ card_id: "newly-due", is_new: false }], dueCount: 1, newAvailable: 0 };
    },
    now: () => 3000
  });
  assert.equal((await controller.current()).card_id, "newly-due");
  assert.equal(queueCalls, 1);
});
