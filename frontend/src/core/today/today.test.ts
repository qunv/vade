import { describe, expect, it } from "vitest";
import { estimateStudyMinutes } from "./today";

describe("today", () => {
  it("Today estimates review commitment conservatively without fake precision", () => {
    expect(estimateStudyMinutes({ count: 12, mode: "review" })).toBe(6);
    expect(estimateStudyMinutes({ count: 5, mode: "new" })).toBe(4);
  });

  it("Today prefers the learner's observed session pace when enough evidence exists", () => {
    expect(estimateStudyMinutes({ count: 6, sessionStatus: { stats: { answered: 3, durationMs: 120000 } } })).toBe(4);
    expect(estimateStudyMinutes({ count: 6, lastSummary: { total: 4, durationMs: 200000 } })).toBe(5);
  });

  it("Today ignores one-card noise and bounds implausible timing history", () => {
    expect(estimateStudyMinutes({ count: 4, sessionStatus: { stats: { answered: 1, durationMs: 300000 } } })).toBe(2);
    expect(estimateStudyMinutes({ count: 4, lastSummary: { total: 4, durationMs: 4000 } })).toBe(1);
    expect(estimateStudyMinutes({ count: 2, lastSummary: { total: 2, durationMs: 900000 } })).toBe(3);
  });
});
