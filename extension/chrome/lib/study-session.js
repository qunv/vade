import { STORAGE } from "./constants.js";

export function createStudySessionController({ storage, authStatus, getStudyQueue, now = () => Date.now() }) {
  if (!storage || typeof storage.get !== "function" || typeof storage.set !== "function" || typeof storage.remove !== "function") {
    throw new TypeError("study session storage is required");
  }
  if (typeof authStatus !== "function" || typeof getStudyQueue !== "function") {
    throw new TypeError("study session auth and queue dependencies are required");
  }

  async function ensure() {
    const stored = await storage.get(STORAGE.ACTIVE_STUDY_SESSION);
    const existing = stored[STORAGE.ACTIVE_STUDY_SESSION];
    const existingCards = Array.isArray(existing?.cards) ? existing.cards : [];
    const existingIndex = Math.max(0, Number(existing?.index || 0));
    const notificationSession = String(existing?.source || "").startsWith("notification");
    if (existing && (notificationSession || existingIndex < existingCards.length)) return existing;
    const status = await authStatus();
    if (!status.authenticated) return newSession([], {}, now());
    const queue = await getStudyQueue(30);
    const session = newSession(queue.items || [], {
      dueCount: queue.dueCount,
      newAvailable: queue.newAvailable
    }, now(), "study");
    await storage.set({ [STORAGE.ACTIVE_STUDY_SESSION]: session });
    return session;
  }

  async function start(cards, counts = {}, source = "study") {
    const session = newSession(cards, counts, now(), source);
    const values = { [STORAGE.ACTIVE_STUDY_SESSION]: session };
    if (session.cards[0]) values[STORAGE.ACTIVE_REVIEW_CARD] = session.cards[0];
    await storage.set(values);
    if (!session.cards[0]) await storage.remove(STORAGE.ACTIVE_REVIEW_CARD);
    await storage.remove(STORAGE.LAST_STUDY_SUMMARY);
    return studySessionStatus(session);
  }

  async function current() {
    const session = await ensure();
    const card = session.cards[session.index] || null;
    if (card) await storage.set({ [STORAGE.ACTIVE_REVIEW_CARD]: card });
    else await storage.remove(STORAGE.ACTIVE_REVIEW_CARD);
    return card;
  }

  async function status() {
    return studySessionStatus(await ensure());
  }

  async function peek() {
    const stored = await storage.get(STORAGE.ACTIVE_STUDY_SESSION);
    const session = stored[STORAGE.ACTIVE_STUDY_SESSION];
    const cards = Array.isArray(session?.cards) ? session.cards : [];
    const index = Math.max(0, Number(session?.index || 0));
    if (!session || cards.length === 0 || index >= cards.length) return null;
    return studySessionStatus(session);
  }

  async function advance(rating, durationMs, responseData = {}) {
    const session = await ensure();
    const card = session.cards[session.index] || null;
    if (!card) return { completed: true, status: studySessionStatus(session) };
    const key = ["again", "hard", "good", "easy"][Number(rating) - 1];
    if (key) session.stats[key] += 1;
    session.stats.answered += 1;
    session.stats.durationMs += Math.max(0, Number(durationMs) || 0);
    if (card.is_new) session.stats.newIntroduced += 1;
    if (responseData?.hint_used) session.stats.hintsUsed += 1;
    session.index += 1;

    const completed = session.index >= session.cards.length;
    if (completed) {
      const summary = {
        ...session.stats,
        total: session.cards.length,
        startedAt: session.startedAt,
        completedAt: now()
      };
      await storage.set({ [STORAGE.LAST_STUDY_SUMMARY]: summary });
      await storage.remove([STORAGE.ACTIVE_STUDY_SESSION, STORAGE.ACTIVE_REVIEW_CARD]);
      return { completed: true, status: { ...studySessionStatus(session), completed: true } };
    }

    await storage.set({
      [STORAGE.ACTIVE_STUDY_SESSION]: session,
      [STORAGE.ACTIVE_REVIEW_CARD]: session.cards[session.index]
    });
    return { completed: false, status: studySessionStatus(session) };
  }

  async function summary() {
    const stored = await storage.get(STORAGE.LAST_STUDY_SUMMARY);
    return stored[STORAGE.LAST_STUDY_SUMMARY] || null;
  }

  async function reset() {
    await storage.remove([STORAGE.ACTIVE_STUDY_SESSION, STORAGE.ACTIVE_REVIEW_CARD, STORAGE.LAST_STUDY_SUMMARY]);
    return status();
  }

  return { start, current, status, peek, advance, summary, reset };
}

export function studySessionStatus(session) {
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
    source: String(session?.source || "study")
  };
}

export function emptyStudyStats() {
  return { answered: 0, again: 0, hard: 0, good: 0, easy: 0, hintsUsed: 0, newIntroduced: 0, durationMs: 0 };
}

function newSession(cards, counts, startedAt, source = "study") {
  return {
    cards: Array.isArray(cards) ? cards : [],
    index: 0,
    startedAt,
    source,
    dueCount: Number(counts?.dueCount || 0),
    newAvailable: Number(counts?.newAvailable || 0),
    stats: emptyStudyStats()
  };
}
