import { describe, expect, it } from "vitest";
import { checkGrammarQuickAnswer, grammarStartRecommendation } from "./journey";

describe("grammar journey", () => {
  it("grammar landing uses real mistake evidence before continue history", () => {
    const recommendation = grammarStartRecommendation({
      lastTopicId: "present-simple",
      mistakes: [
        { target_key: "present-perfect", attempts: 4, mistakes: 3, recent_wrong: 2 },
        { target_key: "passive-present", attempts: 2, mistakes: 2, recent_wrong: 1 },
      ],
    });
    expect(recommendation.mode).toBe("recover");
    expect(recommendation.topicId).toBe("present-perfect");
  });

  it("grammar landing continues a real lesson and otherwise starts from sentence foundations", () => {
    expect(grammarStartRecommendation({ lastTopicId: "passive-present" })).toStrictEqual({
      mode: "continue",
      topicId: "passive-basics",
      evidence: null,
    });
    expect(grammarStartRecommendation()).toStrictEqual({ mode: "start", topicId: "basic-word-order", evidence: null });
  });

  it("grammar quick check compares a typed learner decision without storing or scoring it", () => {
    expect(checkGrammarQuickAnswer(" Have known. ", "have known")).toBe(true);
    expect(checkGrammarQuickAnswer("knew", "have known")).toBe(false);
  });
});
