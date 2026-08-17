import test from "node:test";
import assert from "node:assert/strict";
import {
  GRAMMAR_LESSONS,
  grammarGroupGuide,
  grammarLesson,
  grammarLessonSearchText,
  localizeGrammarValue
} from "../lib/grammar-lessons.js";
import { GRAMMAR_GROUPS, GRAMMAR_TOPICS, grammarGroupTopics } from "../lib/grammar-map.js";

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

test("every grammar system has a learner mental-model guide", () => {
  assert.equal(GRAMMAR_GROUPS.length, 13);
  for (const group of GRAMMAR_GROUPS) {
    const guide = grammarGroupGuide(group.id);
    assert(guide, `${group.id} should have a mental-model guide`);
    assert.equal(guide.rows.length, 4, `${group.id} should expose four comparison anchors`);
    assert(localizeGrammarValue(guide.title, "en"));
    assert(localizeGrammarValue(guide.title, "vi"));
  }
  assert.equal(grammarGroupGuide("tenses-time").rows[2].formula, "have/has + V3");
});

test("selected learning systems have deep lessons for every structure", () => {
  for (const groupId of ["tenses-time", "conditionals-wishes", "modals-auxiliaries", "verb-patterns", "passive-causative", "reported-speech"]) {
    const missing = grammarGroupTopics(groupId).filter((item) => !grammarLesson(item.id)).map((item) => item.id);
    assert.deepEqual(missing, [], `${groupId} has shallow-only topics: ${missing.join(", ")}`);
  }
});

test("grammar lesson search text includes formulas, aliases and mistakes across the full catalog", () => {
  assert.match(grammarLessonSearchText("present-perfect-continuous"), /have been doing/i);
  assert.match(grammarLessonSearchText("third-conditional"), /if had v3/i);
  assert.match(grammarLessonSearchText("wish-if-only"), /wish past/i);
  assert.match(grammarLessonSearchText("must-have-to"), /don't have to/i);
  assert.match(grammarLessonSearchText("few-little"), /a few water/i);
  assert.match(grammarLessonSearchText("negative-inversion"), /never have i/i);
});

test("every grammar topic is a complete learner lesson with no shallow fallback", () => {
  assert.equal(Object.keys(GRAMMAR_LESSONS).length, GRAMMAR_TOPICS.length);
  assert.equal(GRAMMAR_TOPICS.length, 135);
  for (const topic of GRAMMAR_TOPICS) {
    const item = grammarLesson(topic.id);
    assert(item, `${topic.id} is missing a lesson`);
    assert(localizeGrammarValue(item.mentalModel, "en"), `${topic.id} missing English mental model`);
    assert(localizeGrammarValue(item.mentalModel, "vi"), `${topic.id} missing Vietnamese mental model`);
    assert(item.forms.length >= 1, `${topic.id} missing form/rule`);
    assert(item.uses.length >= 1, `${topic.id} missing usage guidance`);
    assert(item.comparisons.length >= 1, `${topic.id} missing comparison/decision guidance`);
    assert(item.mistakes.length >= 1, `${topic.id} missing common mistake`);
    assert(item.quickCheck?.prompt && item.quickCheck?.answer && item.quickCheck?.why, `${topic.id} missing quick check`);
  }
});

test("all learner explanations have both English and Vietnamese copy", () => {
  const bilingual = (value) => Boolean(value && typeof value === "object" && String(value.en || "").trim() && String(value.vi || "").trim());
  for (const topic of GRAMMAR_TOPICS) {
    const item = grammarLesson(topic.id);
    assert(bilingual(item.mentalModel), `${topic.id} mental model is not bilingual`);
    item.forms.forEach((entry, index) => {
      assert(bilingual(entry.label), `${topic.id} form ${index} label is not bilingual`);
      if (entry.note) assert(bilingual(entry.note), `${topic.id} form ${index} note is not bilingual`);
    });
    item.uses.forEach((entry, index) => {
      assert(bilingual(entry.title) && bilingual(entry.copy), `${topic.id} use ${index} is not bilingual`);
    });
    item.comparisons.forEach((entry, index) => {
      assert(bilingual(entry.title) && bilingual(entry.rule), `${topic.id} comparison ${index} is not bilingual`);
      if (entry.left?.meaning) assert(bilingual(entry.left.meaning), `${topic.id} comparison ${index} left meaning is not bilingual`);
      if (entry.right?.meaning) assert(bilingual(entry.right.meaning), `${topic.id} comparison ${index} right meaning is not bilingual`);
    });
    item.mistakes.forEach((entry, index) => assert(bilingual(entry.why), `${topic.id} mistake ${index} explanation is not bilingual`));
    item.notes.forEach((entry, index) => assert(bilingual(entry), `${topic.id} note ${index} is not bilingual`));
    assert(bilingual(item.quickCheck.prompt) && bilingual(item.quickCheck.why), `${topic.id} quick check is not bilingual`);
  }
});

test("few, a few, little, a little teaches the two-axis decision instead of a summary", () => {
  const item = grammarLesson("few-little");
  assert(item);
  assert.deepEqual(item.forms.map((entry) => entry.formula), [
    "few + plural countable noun",
    "a few + plural countable noun",
    "little + uncountable noun",
    "a little + uncountable noun"
  ]);
  assert.equal(item.uses.length, 2);
  assert.match(localizeGrammarValue(item.comparisons[0].rule, "en"), /article a changes the viewpoint/i);
  assert(item.mistakes.some((entry) => entry.wrong.includes("a few water")));
  assert.equal(item.quickCheck.answer, "a little");
});

test("existing deep lessons are completed to the same learning contract", () => {
  const pastContinuous = grammarLesson("past-continuous");
  const reportingPassive = grammarLesson("reporting-passive");
  assert(pastContinuous.mistakes.length >= 1);
  assert(reportingPassive.uses.length >= 1);
  assert(reportingPassive.mistakes.length >= 1);
  assert(reportingPassive.quickCheck);
});
