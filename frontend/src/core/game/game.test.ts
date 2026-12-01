import { describe, expect, it } from "vitest";
import type { LibraryItem } from "../api/library";
import type { ReviewCard } from "../study/review";
import {
  composeWaves,
  deleteInput,
  escapeTarget,
  finalRating,
  finishResult,
  giveUpTarget,
  hintTarget,
  markIme,
  practiceCorrect,
  recallKey,
  startTarget,
  typeLetter,
  type FlightTarget,
} from "./game";

function card(term: string, type = "RECALL_TERM", extras: Partial<ReviewCard> = {}): ReviewCard {
  return {
    card_id: term + type,
    card_type: type,
    display_text: term,
    primary_meaning: "từ ví dụ",
    schedule_version: 1,
    ...extras,
  };
}
function library(term: string, state = "LEARNING", extras: Partial<LibraryItem> = {}): LibraryItem {
  return { id: term, display_text: term, primary_meaning: "từ ví dụ", learning_state: state, ...extras };
}
function target(term: string, type = "RECALL_TERM") {
  const item = composeWaves([card(term, type)]).flat()[0];
  if (!item) throw new Error("Invalid test target");
  return startTarget(item);
}
const type = (start: FlightTarget, keys: string, now = 1000) =>
  [...keys].reduce((s, key) => typeLetter(s, key, now), start);
const result = (state: FlightTarget) => finishResult(state, 4000, "2026-11-20T02:10:00.000Z", "fixed");

describe("game queue", () => {
  it("checks direction and cue safety before exposing the FSRS schedule", () => {
    const items = composeWaves([
      card("change", "CLOZE", { context_sentence: "People Change when circumstances change." }),
      card("teach", "CLOZE", { context_sentence: "He teaches now." }),
      card("act", "CLOZE", { context_sentence: "Act act!" }),
      card("run", "CLOZE", { context_sentence: "Run with the runners." }),
      card("cat", "RECALL_TERM", { custom_meaning: "cat: a small pet" }),
      card("cloud", "RECALL_TERM", { primary_meaning: "", custom_meaning: "mây" }),
      card("mouse", "RECALL_MEANING"),
      card("lost", "RECALL_TERM", { schedule_version: 0 }),
      card("mots", "RECALL_TERM", { source_language: "fr" }),
    ]).flat();
    expect(items.map((x) => x.term).sort()).toEqual(["change", "cloud", "mouse"]);
    expect(items.find((x) => x.term === "change")?.prompt).toBe("People ______ when circumstances ______.");
    expect(items.find((x) => x.term === "mouse")).toMatchObject({ grading: "practice", givenLetters: 1 });
    expect(items.find((x) => x.term === "cloud")).toMatchObject({
      grading: "fsrs-full",
      prompt: "mây",
      scheduleVersion: 1,
    });
  });

  it("selects a single graded direction for a word and leaves invalid due cards out of filler", () => {
    const words = composeWaves(
      [card("one", "RECALL_MEANING"), card("ONE"), card("two", "CLOZE")],
      [library("one"), library("two")],
    ).flat();
    expect(words.map((x) => [x.term, x.grading])).toEqual([["ONE", "fsrs-full"]]);
  });

  it("limits a session to 30 in waves of 8, and never pads an already full wave", () => {
    const many = Array.from({ length: 36 }, (_, n) => card("word" + n));
    expect(composeWaves(many).map((wave) => wave.length)).toEqual([8, 8, 8, 6]);
    expect(composeWaves(many.slice(0, 8), [library("extra")]).flat()).toHaveLength(8);
  });

  it("ranks overdue mistakes by the existing recall key, then due date, then teaches new words in pairs", () => {
    const fillers = [
      library("late", "LEARNING", { due_at: "2027-03-01" }),
      library("early", "LEARNING", { due_at: "2027-02-01" }),
      library("Trouble"),
      library("unused", "DUE"),
      library("newbie", "NEW"),
    ];
    const wave = composeWaves([card("fresh", "RECALL_MEANING", { is_new: true })], fillers, [
      { domain: "VOCABULARY", target_key: recallKey("trouble"), recent_wrong: 2 },
    ]).flat();
    expect(wave.map((i) => i.term)).toEqual(["fresh", "Trouble", "early", "late", "newbie", "fresh", "newbie"]);
    expect(wave.map((i) => i.promptKind)).toEqual([
      "intro",
      "meaning",
      "meaning",
      "meaning",
      "intro",
      "meaning",
      "meaning",
    ]);
    expect(wave.filter((item) => item.grading === "new")).toEqual([
      expect.objectContaining({ term: "fresh", cardId: "freshRECALL_MEANING", scheduleVersion: 1 }),
    ]);
  });
});

describe("game input and evidence", () => {
  it("accepts optional punctuation, NFKC and case without leaking the final hint", () => {
    const state = target("well-known");
    const almost = type(state, "ＷELL'kN-ow");
    expect(almost.misses).toEqual([]);
    expect(hintTarget(almost)).toBe(almost);
    const done = type(almost, "n");
    expect(finalRating(state.item, result(done))).toBe(3);
    const hinted = type(hintTarget(state), "wellknown");
    expect(finalRating(state.item, result(hinted))).toBe(2);
  });

  it("requires explicit confirmation of a slip, preserving wrong keys and position", () => {
    const slipped = type(target("soft"), "saoft");
    const answer = result(slipped);
    expect(answer).toMatchObject({
      outcome: "slip",
      misses: [{ at: 1, key: "a" }],
      keys: "saoft",
      clientReviewId: "fixed",
      durationMs: 4000,
    });
    expect(finalRating(slipped.item, answer)).toBeNull();
    expect(finalRating(slipped.item, { ...answer, override: "typo" })).toBe(2);
    expect(finalRating(slipped.item, { ...answer, override: "wrong-word" })).toBe(1);
    expect(finalRating(slipped.item, { ...answer, override: "guessed" })).toBe(1);
  });

  it("keeps copy evidence separate from grading and does not grade a timeout during recall", () => {
    const start = target("sky");
    const copying = type(start, "xxz");
    expect(copying.copying).toBe(true);
    expect(result(type(copying, "xsky"))).toMatchObject({ outcome: "revealed", misses: copying.misses });
    expect(finalRating(start.item, result(escapeTarget(giveUpTarget(start))))).toBe(1);
    expect(finalRating(start.item, result(escapeTarget(type(start, "s"))))).toBeNull();
    expect(finalRating(start.item, result(type(start, "xxsky")))).toBe(2);
  });

  it("keeps the whole target ungraded after IME interference, even if the warning clears", () => {
    const start = target("clearly");
    const ime = deleteInput(type(start, "đ"), 1000);
    const replay = type(ime, "x", 1150 - 1);
    expect(replay.misses).toEqual([]);
    expect(type(ime, "x", 1150).misses).toHaveLength(1);
    const done = type(replay, "clearly");
    expect(done).toMatchObject({ imeWarning: false, imeAffected: true, outcome: "correct" });
    expect(finalRating(start.item, { ...result(done), override: "guessed" })).toBeNull();
    expect(type(deleteInput(start, 1000), "x", 1001).misses).toHaveLength(1);
    expect(markIme(start).imeAffected).toBe(true);
  });

  it("does not turn recognition, escaped, copy or IME evidence into practice successes", () => {
    const start = target("bridge", "RECALL_MEANING");
    const good = result(type(start, "bridge"));
    expect(practiceCorrect(start.item, good)).toBe(true);
    expect(finalRating(start.item, { ...good, override: "guessed" })).toBeNull();
    expect(practiceCorrect(start.item, { ...good, outcome: "revealed" })).toBe(false);
    expect(practiceCorrect(start.item, { ...good, outcome: "escaped" })).toBeNull();
    expect(practiceCorrect(start.item, { ...good, imeAffected: true })).toBeNull();
    expect(practiceCorrect(start.item, { ...good, outcome: "slip" })).toBeNull();
    expect(practiceCorrect({ ...start.item, promptKind: "intro" }, good)).toBeNull();
  });
});
