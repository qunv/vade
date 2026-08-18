import test from "node:test";
import assert from "node:assert/strict";
import { checkGrammarQuickAnswer, grammarStartRecommendation } from "../lib/grammar-journey.js";

test("grammar landing uses real mistake evidence before continue history", () => {
  const recommendation = grammarStartRecommendation({
    lastTopicId: "present-simple",
    mistakes: [
      { target_key: "present-perfect", attempts: 4, mistakes: 3, recent_wrong: 2 },
      { target_key: "passive-present", attempts: 2, mistakes: 2, recent_wrong: 1 }
    ]
  });
  assert.equal(recommendation.mode, "recover");
  assert.equal(recommendation.topicId, "present-perfect");
});

test("grammar landing continues a real lesson and otherwise starts from sentence foundations", () => {
  assert.deepEqual(grammarStartRecommendation({ lastTopicId: "passive-present" }), { mode: "continue", topicId: "passive-basics", evidence: null });
  assert.deepEqual(grammarStartRecommendation(), { mode: "start", topicId: "basic-word-order", evidence: null });
});

test("grammar quick check compares a typed learner decision without storing or scoring it", () => {
  assert.equal(checkGrammarQuickAnswer(" Have known. ", "have known"), true);
  assert.equal(checkGrammarQuickAnswer("knew", "have known"), false);
});
