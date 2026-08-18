import test from "node:test";
import assert from "node:assert/strict";
import { GRAMMAR_PRACTICE, grammarPracticeForTopic, rankedGrammarPractice } from "../lib/grammar-practice.js";
import { GRAMMAR_TOPICS } from "../lib/grammar-map.js";
import { GRAMMAR_TRANSFORMS, grammarTransformsForTopic } from "../lib/production-practice.js";
import { IPA_LISTEN_PRACTICE } from "../lib/ipa-map.js";
import { mistakePriority, practiceEvent, rankByMistakes } from "../lib/learning-signals.js";

test("practice event keeps only bounded product evidence", () => {
  const event = practiceEvent({
    domain: "GRAMMAR", activity: "MULTIPLE_CHOICE", targetKey: "present-perfect", contrastKey: "past-simple",
    correct: false, durationMS: 900, metadata: { exercise_id: "pp-vs-past-1" }
  });
  assert.equal(event.domain, "GRAMMAR");
  assert.equal(event.target_key, "present-perfect");
  assert.equal(event.correct, false);
  assert.equal(event.duration_ms, 900);
  assert.equal(event.metadata.exercise_id, "pp-vs-past-1");
});

test("recent repeated mistakes outrank older or recovered skills", () => {
  assert(mistakePriority({ attempts: 3, mistakes: 2, recent_wrong: 2 }) > mistakePriority({ attempts: 10, mistakes: 5, recent_wrong: 0 }));
  const ranked = rankByMistakes(IPA_LISTEN_PRACTICE, [{ target_key: "theta", attempts: 2, mistakes: 2, recent_wrong: 2 }], (item) => item.answerId);
  assert.equal(ranked[0].answerId, "theta");
  assert.equal(ranked[0].contrastId, "s");
});

test("grammar practice is valid and adapts by grammar target", () => {
  assert.equal(GRAMMAR_PRACTICE.length, 20);
  assert.equal(new Set(GRAMMAR_PRACTICE.map((item) => item.id)).size, GRAMMAR_PRACTICE.length);
  for (const item of GRAMMAR_PRACTICE) {
    assert(item.choices.includes(item.answer), `${item.id} answer is not a choice`);
    assert(item.topicId && item.explanation?.en && item.explanation?.vi, `${item.id} lacks learner feedback`);
  }
  const ranked = rankedGrammarPractice([{ target_key: "wish-if-only", attempts: 3, mistakes: 2, recent_wrong: 2 }]);
  assert.equal(ranked[0].topicId, "wish-if-only");
});


test("grammar practice and production always point to canonical lessons", () => {
  const ids = new Set(GRAMMAR_TOPICS.map((item) => item.id));
  for (const item of GRAMMAR_PRACTICE) assert(ids.has(item.topicId), `${item.id} points to missing lesson ${item.topicId}`);
  for (const item of GRAMMAR_TRANSFORMS) assert(ids.has(item.topicId), `${item.id} points to missing lesson ${item.topicId}`);
  assert.equal(grammarPracticeForTopic("passive-present")[0]?.topicId, "passive-basics");
  assert.equal(grammarTransformsForTopic("passive-past")[0]?.topicId, "passive-tenses");
});
