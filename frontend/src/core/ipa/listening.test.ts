// Ported from extension/chrome/tests/listening-lab.test.js (the speech-rate case
// lives with pronunciation tests).
import { describe, expect, it } from "vitest";
import {
  compareDictation,
  DICTATION_DRILLS,
  listeningTargetLabel,
  MINIMAL_PAIR_DRILLS,
  normalizeDictation,
  SHADOWING_DRILLS,
} from "./listening";

describe("listening drills", () => {
  it("minimal-pair drills do not teach a fixed answer position", () => {
    expect(MINIMAL_PAIR_DRILLS).toHaveLength(8);
    expect(new Set(MINIMAL_PAIR_DRILLS.map((item) => item.id)).size).toBe(MINIMAL_PAIR_DRILLS.length);
    const left = MINIMAL_PAIR_DRILLS.filter((item) => item.answer === item.left.word).length;
    const right = MINIMAL_PAIR_DRILLS.filter((item) => item.answer === item.right.word).length;
    expect(left > 0 && right > 0).toBe(true);
    for (const item of MINIMAL_PAIR_DRILLS) expect([item.left.word, item.right.word]).toContain(item.answer);
  });

  it("dictation normalization is strict about words but tolerant of case and punctuation", () => {
    expect(normalizeDictation("  She WORKS at the office! ")).toBe("she works at the office");
    expect(compareDictation("She works at the office on Fridays", "She works at the office on Fridays.").correct).toBe(
      true,
    );
  });

  it("dictation alignment isolates an omitted word instead of cascading every later token", () => {
    const comparison = compareDictation("She works at office on Fridays", "She works at the office on Fridays.");
    expect(comparison.correct).toBe(false);
    expect(comparison.tokens.find((item) => item.expected === "the")?.match).toBe(false);
    expect(comparison.tokens.find((item) => item.expected === "office")?.match).toBe(true);
    expect(comparison.tokens.find((item) => item.expected === "fridays")?.match).toBe(true);
  });

  it("listening content progresses from contrast to sentence capture and shadowing", () => {
    expect(DICTATION_DRILLS).toHaveLength(8);
    expect(SHADOWING_DRILLS.length).toBeGreaterThanOrEqual(6);
    expect(DICTATION_DRILLS.every((item) => item.sentence.split(" ").length >= 5 && item.hint.en && item.hint.vi)).toBe(
      true,
    );
    expect(SHADOWING_DRILLS.every((item) => item.chunks.length >= 2 && item.focus.en && item.focus.vi)).toBe(true);
    expect(listeningTargetLabel("pair:i-short-i-long")).toMatch(/ship\/sheep/);
    expect(listeningTargetLabel("dictation:articles")).toMatch(/Dictation/i);
    expect(listeningTargetLabel("shadow:daily-plan")).toMatch(/^Shadowing · I'm going to finish/);
  });
});
