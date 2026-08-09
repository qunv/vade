import test from "node:test";
import assert from "node:assert/strict";
import { buildCloze, checkPracticeAnswer, normalizePracticeAnswer, primaryPracticeMeaning } from "../lib/practice.js";

test("practice answer comparison is normalization-only and deterministic", () => {
  assert.equal(normalizePracticeAnswer("  Resilient   "), "resilient");
  assert.equal(checkPracticeAnswer("RESILIENT", "resilient"), true);
  assert.equal(checkPracticeAnswer("resilience", "resilient"), false);
});

test("cloze replaces the practiced term without inventing context", () => {
  assert.equal(buildCloze("The economy remained resilient despite shocks.", "resilient"), "The economy remained _____ despite shocks.");
  assert.equal(buildCloze("No matching word here.", "resilient"), "No matching word here.");
});

test("practice meaning respects user primary selection", () => {
  assert.equal(primaryPracticeMeaning({ meanings: [{ meaning_text: "a" }, { meaning_text: "b", is_primary: true }] }), "b");
  assert.equal(primaryPracticeMeaning({ custom_meaning: "my meaning", meanings: [{ meaning_text: "a" }] }), "my meaning");
});
