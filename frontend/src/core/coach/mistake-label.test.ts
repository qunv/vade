import { describe, expect, it } from "vitest";
import { mistakeTargetLabel } from "./mistake-label";

describe("mistakeTargetLabel", () => {
  it("names listening and speaking targets the way the extension does", () => {
    expect(mistakeTargetLabel({ domain: "LISTENING", target_key: "pair:i-short-i-long" })).toMatch(/ship\/sheep/);
    expect(mistakeTargetLabel({ domain: "LISTENING", target_key: "dictation:weak-forms" })).toBe(
      "Dictation · weak forms",
    );
    expect(mistakeTargetLabel({ domain: "SPEAKING", target_key: "speak:future-plan" })).toMatch(
      /^Speaking · Describe one plan/,
    );
  });

  it("names grammar and pronunciation targets and falls back to the key", () => {
    expect(mistakeTargetLabel({ domain: "PRONUNCIATION", target_key: "unknown-sound" })).toBe("unknown-sound");
    expect(mistakeTargetLabel({ domain: "OTHER", target_key: "x" })).toBe("x");
  });
});
