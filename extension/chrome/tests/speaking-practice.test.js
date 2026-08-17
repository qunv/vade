import test from "node:test";
import assert from "node:assert/strict";
import { SPEAKING_PROMPTS, rankSpeakingPrompts, recentSpeakingWords, speakingTargetLabel } from "../lib/speaking-practice.js";

test("guided speaking prompts are curated, bilingual and tied to a target structure", () => {
  assert.equal(SPEAKING_PROMPTS.length, 8);
  assert.equal(new Set(SPEAKING_PROMPTS.map((item) => item.id)).size, SPEAKING_PROMPTS.length);
  for (const item of SPEAKING_PROMPTS) {
    assert(item.grammarTarget && item.grammarCue && item.model);
    assert(item.question.en && item.question.vi);
    assert.equal(item.cues.length, 2);
    assert(item.cues.every((cue) => cue.en && cue.vi));
  }
});

test("recent speaking words stay small, ordered and deduplicated", () => {
  const words = recentSpeakingWords({ recent: [
    { display_text: "policy" },
    { display_text: "Policy" },
    { display_text: "evidence" },
    { display_text: "impact" }
  ] });
  assert.deepEqual(words, ["policy", "evidence"]);
});

test("direct speaking difficulty outranks grammar weakness for prompt recovery", () => {
  const ranked = rankSpeakingPrompts(
    [{ target_key: "speak:future-plan", attempts: 2, mistakes: 2, recent_wrong: 2 }],
    [{ target_key: "second-conditional", attempts: 3, mistakes: 3, recent_wrong: 3 }]
  );
  assert.equal(ranked[0].id, "future-plan");
});

test("without a direct speaking miss, grammar evidence chooses a matching speaking prompt", () => {
  const ranked = rankSpeakingPrompts([], [{ target_key: "second-conditional", attempts: 2, mistakes: 2, recent_wrong: 2 }]);
  assert.equal(ranked[0].id, "imagined-place");
});

test("speaking mistake targets become learner-readable labels", () => {
  assert.match(speakingTargetLabel("speak:imagined-place"), /^Speaking · If you could live anywhere/);
  assert.equal(speakingTargetLabel("unknown"), "unknown");
});
