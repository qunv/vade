import test from "node:test";
import assert from "node:assert/strict";
import { GRAMMAR_TRANSFORMS, checkTransformationAnswer, productionTargetLabel, rankedGrammarTransforms, sentenceUseEvidence } from "../lib/production-practice.js";

test("grammar transformations cover several production families with curated answers", () => {
  assert.equal(GRAMMAR_TRANSFORMS.length, 12);
  assert.equal(new Set(GRAMMAR_TRANSFORMS.map((item) => item.id)).size, GRAMMAR_TRANSFORMS.length);
  for (const item of GRAMMAR_TRANSFORMS) {
    assert(item.topicId && item.source && item.model && item.answers.length >= 1);
    assert(item.instruction.en && item.instruction.vi && item.explanation.en && item.explanation.vi);
    assert(checkTransformationAnswer(item.model, item.answers), `${item.id} model answer must be accepted`);
  }
});

test("transformation checking ignores presentation punctuation but not grammar words", () => {
  const reported = GRAMMAR_TRANSFORMS.find((item) => item.id === "reported-will");
  assert.equal(checkTransformationAnswer("she said that she would call me the next day!", reported.answers), true);
  assert.equal(checkTransformationAnswer("She said she will call me tomorrow.", reported.answers), false);
});

test("sentence-use evidence requires a lexical target and enough context", () => {
  assert.deepEqual(sentenceUseEvidence("The new policy affects remote work.", "policy"), { containsTarget: true, wordCount: 6, enoughContext: true });
  assert.equal(sentenceUseEvidence("The party was fun tonight.", "art").containsTarget, false);
  assert.equal(sentenceUseEvidence("This policy matters.", "policy").enoughContext, false);
  assert.equal(sentenceUseEvidence("Open weight models can run locally today.", "open weight models").containsTarget, true);
});

test("writing mistakes reorder the rewrite deck and produce human labels", () => {
  const ranked = rankedGrammarTransforms([{ target_key: "transform:wish-present", attempts: 2, mistakes: 2, recent_wrong: 2 }]);
  assert.equal(ranked[0].id, "wish-present");
  assert.match(productionTargetLabel("transform:wish-present"), /^Rewrite · I wish/);
  assert.equal(productionTargetLabel("word:policy"), "Use · policy");
  assert.equal(productionTargetLabel("recall:policy"), "Recall · policy");
});
