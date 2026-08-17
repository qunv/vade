import test from "node:test";
import assert from "node:assert/strict";
import {
  GRAMMAR_LESSONS,
  grammarGroupGuide,
  grammarLesson,
  grammarLessonSearchText,
  localizeGrammarValue
} from "../lib/grammar-lessons.js";
import { grammarGroupTopics } from "../lib/grammar-map.js";

test("grammar lesson engine exposes structured learner content", () => {
  const presentPerfect = grammarLesson("present-perfect");
  assert(presentPerfect, "present perfect should have a deep lesson");
  assert.equal(presentPerfect.forms.length, 3);
  assert.equal(presentPerfect.forms[0].formula, "S + have/has + V3");
  assert(presentPerfect.uses.length >= 4);
  assert(presentPerfect.markers.includes("since"));
  assert(presentPerfect.comparisons.some((item) => localizeGrammarValue(item.title, "en").includes("past simple")));
  assert(presentPerfect.mistakes.some((item) => item.wrong.includes("yesterday")));
  assert.equal(presentPerfect.quickCheck.answer, "have known");
});

test("wish lesson models present, past and desired-change meanings", () => {
  const wish = grammarLesson("wish-if-only");
  assert(wish);
  assert.deepEqual(wish.forms.map((item) => item.formula), [
    "wish + past simple",
    "wish + past perfect",
    "wish + would + V1"
  ]);
  assert(wish.mistakes.some((item) => item.right.includes("I wish I knew")));
});

test("high-value grammar systems have mental-model guides", () => {
  const tenses = grammarGroupGuide("tenses-time");
  const conditionals = grammarGroupGuide("conditionals-wishes");
  const modals = grammarGroupGuide("modals-auxiliaries");
  const verbPatterns = grammarGroupGuide("verb-patterns");
  const passive = grammarGroupGuide("passive-causative");
  const reported = grammarGroupGuide("reported-speech");
  assert.equal(tenses.rows.length, 4);
  assert.equal(conditionals.rows.length, 4);
  assert.equal(modals.rows.length, 4);
  assert.equal(verbPatterns.rows.length, 4);
  assert.equal(passive.rows.length, 4);
  assert.equal(reported.rows.length, 4);
  assert.equal(tenses.rows[2].formula, "have/has + V3");
});

test("selected learning systems have deep lessons for every structure", () => {
  for (const groupId of ["tenses-time", "conditionals-wishes", "modals-auxiliaries", "verb-patterns", "passive-causative", "reported-speech"]) {
    const missing = grammarGroupTopics(groupId).filter((item) => !grammarLesson(item.id)).map((item) => item.id);
    assert.deepEqual(missing, [], `${groupId} has shallow-only topics: ${missing.join(", ")}`);
  }
});

test("deep lesson search text includes formulas, aliases and mistakes", () => {
  assert.match(grammarLessonSearchText("present-perfect-continuous"), /have been doing/i);
  assert.match(grammarLessonSearchText("third-conditional"), /if had v3/i);
  assert.match(grammarLessonSearchText("wish-if-only"), /wish past/i);
  assert.match(grammarLessonSearchText("must-have-to"), /don't have to/i);
});

test("lesson catalog is a progressive enhancement, not a duplicate topic catalog", () => {
  assert(Object.keys(GRAMMAR_LESSONS).length >= 30);
  assert.equal(grammarLesson("countable-uncountable"), null);
});
