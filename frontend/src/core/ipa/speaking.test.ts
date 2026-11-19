// Ported from extension/chrome/tests/speaking-practice.test.js.
import { describe, expect, it } from "vitest";
import { rankSpeakingPrompts, recentSpeakingWords, SPEAKING_PROMPTS, speakingTargetLabel } from "./speaking";

describe("speaking prompts", () => {
  it("are curated, bilingual and tied to a target structure", () => {
    expect(SPEAKING_PROMPTS).toHaveLength(8);
    expect(new Set(SPEAKING_PROMPTS.map((item) => item.id)).size).toBe(SPEAKING_PROMPTS.length);
    for (const item of SPEAKING_PROMPTS) {
      expect(item.grammarTarget && item.grammarCue && item.model).toBeTruthy();
      expect(item.question.en && item.question.vi).toBeTruthy();
      expect(item.cues).toHaveLength(2);
      expect(item.cues.every((cue) => cue.en && cue.vi)).toBe(true);
    }
  });

  it("recent speaking words stay small, ordered and deduplicated", () => {
    expect(
      recentSpeakingWords({
        recent: [
          { display_text: "policy" },
          { display_text: "Policy" },
          { display_text: "evidence" },
          { display_text: "impact" },
        ],
      }),
    ).toStrictEqual(["policy", "evidence"]);
  });

  it("direct speaking difficulty outranks grammar weakness for prompt recovery", () => {
    const ranked = rankSpeakingPrompts(
      [{ target_key: "speak:future-plan", attempts: 2, mistakes: 2, recent_wrong: 2 }],
      [{ target_key: "second-conditional", attempts: 3, mistakes: 3, recent_wrong: 3 }],
    );
    expect(ranked[0]?.id).toBe("future-plan");
  });

  it("without a direct speaking miss, grammar evidence chooses a matching prompt", () => {
    const ranked = rankSpeakingPrompts(
      [],
      [{ target_key: "second-conditional", attempts: 2, mistakes: 2, recent_wrong: 2 }],
    );
    expect(ranked[0]?.id).toBe("imagined-place");
  });

  it("speaking mistake targets become learner-readable labels", () => {
    expect(speakingTargetLabel("speak:imagined-place")).toMatch(/^Speaking · If you could live anywhere/);
    expect(speakingTargetLabel("unknown")).toBe("unknown");
  });
});
