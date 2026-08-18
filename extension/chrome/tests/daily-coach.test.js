import test from "node:test";
import assert from "node:assert/strict";
import { buildDailyFocus, coachStudyAnchor, completionCoachCards, focusBucket, focusRoute, selectCoachReadingPick, visibleCoachCards } from "../lib/daily-coach.js";

test("daily coach always keeps scheduled study ahead of adaptive recovery", () => {
  const plan = buildDailyFocus({
    home: { due_count: 3, new_available: 5 },
    mistakes: [
      { domain: "GRAMMAR", target_key: "present-perfect", attempts: 3, mistakes: 2, recent_wrong: 2 },
      { domain: "PRONUNCIATION", target_key: "theta", attempts: 2, mistakes: 2, recent_wrong: 2 },
      { domain: "VOCABULARY", target_key: "recall:policy", attempts: 2, mistakes: 1, recent_wrong: 1 }
    ],
    labelForMistake: (item) => item.target_key
  });
  assert.deepEqual(coachStudyAnchor(plan), { kind: "study", subtype: "due", count: 3, href: "#/review" });
  assert.equal(visibleCoachCards(plan).length, 2, "scheduled study should cap recovery to two follow-ups");
  assert.deepEqual(new Set(visibleCoachCards(plan).map((item) => item.bucket)), new Set(["structure", "listening"]));
});

test("new words stay optional and do not masquerade as scheduled study", () => {
  const plan = buildDailyFocus({
    home: { due_count: 0, new_available: 5 },
    mistakes: [
      { domain: "GRAMMAR", target_key: "present-perfect", attempts: 2, mistakes: 2, recent_wrong: 2 },
      { domain: "LISTENING", target_key: "dictation:articles", attempts: 3, mistakes: 2, recent_wrong: 1 }
    ],
    labelForMistake: (item) => item.target_key
  });
  assert.equal(coachStudyAnchor(plan), null);
  assert.equal(visibleCoachCards(plan).length, 2);
});

test("when the review queue is clear the coach can surface three distinct recovery skills", () => {
  const plan = buildDailyFocus({
    home: { due_count: 0, new_available: 0 },
    mistakes: [
      { domain: "WRITING", target_key: "transform:passive-past", attempts: 2, mistakes: 2, recent_wrong: 2 },
      { domain: "LISTENING", target_key: "dictation:articles", attempts: 3, mistakes: 2, recent_wrong: 1 },
      { domain: "WRITING", target_key: "word:policy", attempts: 2, mistakes: 1, recent_wrong: 1 }
    ],
    labelForMistake: (item) => item.target_key
  });
  assert.equal(coachStudyAnchor(plan), null);
  assert.deepEqual(plan.map((item) => item.bucket), ["structure", "listening", "production"]);
});

test("daily coach deduplicates mistakes into learner-facing skill buckets", () => {
  const plan = buildDailyFocus({
    mistakes: [
      { domain: "GRAMMAR", target_key: "present-perfect", attempts: 2, mistakes: 2, recent_wrong: 2 },
      { domain: "WRITING", target_key: "transform:passive-past", attempts: 2, mistakes: 2, recent_wrong: 2 },
      { domain: "PRONUNCIATION", target_key: "theta", attempts: 2, mistakes: 1, recent_wrong: 1 }
    ],
    labelForMistake: (item) => item.target_key
  });
  assert.equal(plan.filter((item) => item.bucket === "structure").length, 1);
  assert.equal(plan.filter((item) => item.bucket === "listening").length, 1);
});

test("completion state keeps optional learning short and preserves fresh input", () => {
  const cards = [
    { kind: "recovery", bucket: "structure", label: "Present perfect" },
    { kind: "recovery", bucket: "listening", label: "Dictation" },
    { kind: "recovery", bucket: "speaking", label: "Future plan" },
    { kind: "reading", title: "Fresh story" }
  ];
  assert.deepEqual(completionCoachCards(cards), [cards[0], cards[3]]);
});

test("reading is a final input action, not a fake weakness signal", () => {
  const digest = { articles: [
    { id: "2", title: "Second story", recommended_rank: 2, source_name: "Source B" },
    { id: "1", title: "Best story", recommended_rank: 1, source_name: "Source A" }
  ] };
  const pick = selectCoachReadingPick(digest);
  assert.equal(pick.title, "Best story");
  const plan = buildDailyFocus({ home: { due_count: 1 }, readingPick: pick });
  assert.equal(plan.at(-1).kind, "reading");
  assert.equal(plan.at(-1).title, "Best story");
});

test("focus routes follow where the learner can actually recover the skill", () => {
  assert.equal(focusBucket({ domain: "WRITING", target_key: "transform:wish-present" }), "structure");
  assert.equal(focusRoute({ domain: "WRITING", target_key: "transform:wish-present" }), "#/grammar?tab=produce");
  assert.equal(focusRoute({ domain: "GRAMMAR", target_key: "present-perfect" }), "#/grammar?tab=practice");
  assert.equal(focusRoute({ domain: "LISTENING", target_key: "pair:theta-s" }), "#/ipa?tab=listening");
  assert.equal(focusRoute({ domain: "PRONUNCIATION", target_key: "theta" }), "#/ipa?tab=practice");
  assert.equal(focusRoute({ domain: "SPEAKING", target_key: "speak:future-plan" }), "#/ipa?tab=speaking");
  assert.equal(focusRoute({ domain: "VOCABULARY", target_key: "recall:policy" }), "#/library");
});
