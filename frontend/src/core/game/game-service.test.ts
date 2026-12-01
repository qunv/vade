import { describe, expect, it, vi } from "vitest";
import type { ApiClient } from "../api/client";
import { ApiError } from "../api/errors";
import { createMemoryStorageArea, scopedStorageArea } from "../storage-area";
import { createStudyService } from "../study/study-service";
import { composeWaves, type GameResult } from "./game";
import { createGameService } from "./game-service";

const card = (id: string, cardType = "RECALL_TERM") => ({
  card_id: id,
  schedule_version: 3,
  display_text: id,
  primary_meaning: "có khả năng",
  card_type: cardType,
});
function target(id: string, type?: string) {
  const item = composeWaves([card(id, type)]).flat()[0];
  if (!item) throw new Error("Fixture must produce a playable card");
  return item;
}
const correct = (id: string): GameResult => ({
  itemId: id,
  outcome: "correct",
  keys: id,
  misses: [],
  hintLevel: 0,
  imeAffected: false,
  durationMs: 700,
  answeredAt: "2026-10-10T10:20:30Z",
  clientReviewId: crypto.randomUUID(),
});
function setup(handler: (path: string, init?: RequestInit) => unknown) {
  const request = vi.fn(async (path: string, init?: RequestInit) => handler(path, init));
  const api: ApiClient = { request: request as ApiClient["request"] };
  const session = createMemoryStorageArea();
  const outbox = createMemoryStorageArea();
  return { game: createGameService(api, session, outbox), api, request, session, outbox };
}

describe("game review persistence", () => {
  it("queues confirmed reviews with original identity/time, separates practice and ignores ambiguous answers", async () => {
    let online = false;
    const { game, request, api, session, outbox } = setup((path) => {
      if (path.includes("/answer") && !online) throw new ApiError({ code: "CLIENT_NETWORK_ERROR" });
      return { due_at: "2026-10-15T12:05:00Z" };
    });
    const graded = target("able"),
      practice = target("ability", "RECALL_MEANING"),
      slip = target("about"),
      ime = target("above");
    const results = [
      correct("able"),
      correct("ability"),
      { ...correct("about"), outcome: "slip" as const },
      { ...correct("above"), imeAffected: true },
    ];
    const wave = [graded, practice, slip, ime];
    const receipt = await game.saveWave(wave, results);
    expect(receipt).toEqual({ applied: 0, pending: 1, conflicts: 0, failed: 0, practiceFailed: 0, dueDates: [] });
    const practicePost = request.mock.calls.find(([p]) => p === "/v1/practice/events");
    expect(JSON.parse(String(practicePost?.[1]?.body))).toMatchObject({
      domain: "VOCABULARY",
      target_key: "recall:ability",
      correct: true,
    });
    const queued = Object.values(await outbox.get(null));
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({
      cardId: "able",
      payload: {
        rating: 3,
        client_review_id: results[0]?.clientReviewId,
        reviewed_at: results[0]?.answeredAt,
        schedule_version: 3,
        response_data: { mode: "game", v: 2 },
      },
    });
    online = true;
    const restored = createGameService(api, session, outbox);
    await restored.saveWave(wave, results);
    expect(request.mock.calls.filter(([p]) => p.includes("/practice/"))).toHaveLength(1);
    expect(await restored.flush()).toMatchObject({ sent: 1, pending: 0 });
    expect(await outbox.get(null)).toEqual({});
  });

  it("loads due cards first, fills spare slots from mistakes, and keeps unseen words practice-only", async () => {
    const { game, request } = setup((path) => {
      if (path.startsWith("/v1/study/queue")) return { items: [card("able"), { ...card("begin"), is_new: true }] };
      if (path.startsWith("/v1/library"))
        return {
          items: ["right", "wrong"].map((id) => ({
            id,
            display_text: id,
            primary_meaning: "nghĩa",
            learning_state: "LEARNING",
          })),
        };
      if (path.startsWith("/v1/practice/mistakes"))
        return {
          items: [{ domain: "VOCABULARY", target_key: "recall:wrong", recent_wrong: 2, mistakes: 2, attempts: 3 }],
        };
      throw new Error(path);
    });
    const items = (await game.loadWaves()).flat();
    expect(request.mock.calls[0]?.[0]).toBe("/v1/study/queue?limit=30");
    expect(items.map((item) => item.term)).toEqual(["able", "wrong", "right", "begin", "begin"]);
    expect(items.filter((item) => item.grading === "fsrs-full").map((item) => item.cardId)).toEqual(["able"]);
  });

  it("reports an unconfirmed practice POST without duplicating it when the same draft is saved twice", async () => {
    const { game, request } = setup(() => {
      throw new ApiError({ code: "CLIENT_NETWORK_ERROR" });
    });
    const wave = [target("able", "RECALL_MEANING")],
      results = [correct("able")];
    const [first, second] = await Promise.all([game.saveWave(wave, results), game.saveWave(wave, results)]);
    expect(first).toMatchObject({ practiceFailed: 1, applied: 0, pending: 0 });
    expect(second).toEqual(first);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("isolates the handoff to requested, still-due cards and reports conflicts separately from schedules", async () => {
    const { game, api, session, outbox } = setup((path) => {
      if (path.endsWith("/answer")) throw new ApiError({ status: 409, code: "VOCAB_SCHEDULE_CONFLICT" });
      return { items: [card("about"), card("after")] };
    });
    expect(await game.saveWave([target("able")], [correct("able")])).toMatchObject({
      applied: 0,
      pending: 0,
      conflicts: 1,
      dueDates: [],
    });
    expect(await game.startStudy(["about", "away"])).toBe(1);
    const study = createStudyService({ api, sessionStorage: session, outboxStorage: outbox });
    expect(await study.status()).toMatchObject({ total: 1, source: "paper-plane" });
    expect((await study.current())?.card_id).toBe("about");
    expect(await game.startStudy(["away"])).toBe(0);
  });

  it("does not leave reviewed cards in a previously started flashcard session", async () => {
    const { game, api, session, outbox } = setup((path) =>
      path.includes("reviews/due") ? { items: [card("able"), card("after")] } : {},
    );
    const study = createStudyService({ api, sessionStorage: session, outboxStorage: outbox });
    await study.startDue();
    await game.saveWave([target("able")], [correct("able")]);
    expect((await study.current())?.card_id).toBe("after");
    expect(await study.status()).toMatchObject({ total: 1, remaining: 1 });
  });

  it("resumes only the signed-in user's draft and clears it independently", async () => {
    const { api, session, outbox } = setup(() => ({}));
    const gameFor = (user: string) =>
      createGameService(api, scopedStorageArea(session, user), scopedStorageArea(outbox, user));
    const draft = { wave: 2, results: [correct("able")] };
    await gameFor("ann:").writeDraft(draft);
    expect(await gameFor("bob:").readDraft()).toBeNull();
    await gameFor("bob:").clearDraft();
    expect(await gameFor("ann:").readDraft()).toEqual(draft);
    await gameFor("ann:").clearDraft();
    expect(await gameFor("ann:").readDraft()).toBeNull();
  });
});
