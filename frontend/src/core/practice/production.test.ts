import { describe, expect, it } from "vitest";
import {
  GRAMMAR_TRANSFORMS,
  checkTransformationAnswer,
  productionTargetLabel,
  rankedGrammarTransforms,
  sentenceUseEvidence,
} from "./production";

describe("production practice", () => {
  it("grammar transformations cover several production families with curated answers", () => {
    expect(GRAMMAR_TRANSFORMS.length).toBe(12);
    expect(new Set(GRAMMAR_TRANSFORMS.map((item) => item.id)).size).toBe(GRAMMAR_TRANSFORMS.length);
    for (const item of GRAMMAR_TRANSFORMS) {
      expect(item.topicId && item.source && item.model && item.answers.length >= 1).toBeTruthy();
      expect(item.instruction.en && item.instruction.vi && item.explanation.en && item.explanation.vi).toBeTruthy();
      expect(
        checkTransformationAnswer(item.model, item.answers),
        `${item.id} model answer must be accepted`,
      ).toBeTruthy();
    }
  });

  it("transformation checking ignores presentation punctuation but not grammar words", () => {
    const reported = GRAMMAR_TRANSFORMS.find((item) => item.id === "reported-will");
    expect(reported).toBeDefined();
    const answers = reported?.answers ?? [];
    expect(checkTransformationAnswer("she said that she would call me the next day!", answers)).toBe(true);
    expect(checkTransformationAnswer("She said she will call me tomorrow.", answers)).toBe(false);
  });

  it("sentence-use evidence requires a lexical target and enough context", () => {
    expect(sentenceUseEvidence("The new policy affects remote work.", "policy")).toStrictEqual({
      containsTarget: true,
      wordCount: 6,
      enoughContext: true,
    });
    expect(sentenceUseEvidence("The party was fun tonight.", "art").containsTarget).toBe(false);
    expect(sentenceUseEvidence("This policy matters.", "policy").enoughContext).toBe(false);
    expect(sentenceUseEvidence("Open weight models can run locally today.", "open weight models").containsTarget).toBe(
      true,
    );
  });

  it("writing mistakes reorder the rewrite deck and produce human labels", () => {
    const ranked = rankedGrammarTransforms([
      { target_key: "transform:wish-present", attempts: 2, mistakes: 2, recent_wrong: 2 },
    ]);
    expect(ranked[0]?.id).toBe("wish-present");
    expect(productionTargetLabel("transform:wish-present")).toMatch(/^Rewrite · I wish/);
    expect(productionTargetLabel("word:policy")).toBe("Use · policy");
    expect(productionTargetLabel("recall:policy")).toBe("Recall · policy");
  });
});
