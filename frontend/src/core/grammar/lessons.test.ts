import { describe, expect, it } from "vitest";
import {
  GRAMMAR_LESSONS,
  grammarGroupGuide,
  grammarLesson,
  grammarLessonSearchText,
  localizeGrammarValue,
} from "./lessons";
import { GRAMMAR_GROUPS, GRAMMAR_TOPICS, grammarGroupTopics } from "./map";
import type { GrammarLesson } from "./types";

/** Looks a lesson up and fails the test with the topic id when it does not exist. */
function lessonFor(id: string): GrammarLesson {
  const found = grammarLesson(id);
  expect(found, `${id} should have a lesson`).toBeTruthy();
  if (!found) throw new Error(`${id} should have a lesson`);
  return found;
}

describe("grammar lessons", () => {
  it("grammar lesson engine exposes structured learner content", () => {
    const presentPerfect = lessonFor("present-perfect");
    expect(presentPerfect.forms.length).toBe(3);
    expect(presentPerfect.forms[0]?.formula).toBe("S + have/has + V3");
    expect(presentPerfect.uses.length >= 4).toBeTruthy();
    expect(presentPerfect.markers.includes("since")).toBeTruthy();
    expect(
      presentPerfect.comparisons.some((item) => localizeGrammarValue(item.title, "en").includes("past simple")),
    ).toBeTruthy();
    expect(presentPerfect.mistakes.some((item) => item.wrong.includes("yesterday"))).toBeTruthy();
    expect(presentPerfect.quickCheck?.answer).toBe("have known");
  });

  it("wish lesson models present, past and desired-change meanings", () => {
    const wish = lessonFor("wish-if-only");
    expect(wish.forms.map((item) => item.formula)).toStrictEqual([
      "wish + past simple",
      "wish + past perfect",
      "wish + would + V1",
    ]);
    expect(wish.mistakes.some((item) => item.right.includes("I wish I knew"))).toBeTruthy();
  });

  it("every grammar system has a learner mental-model guide", () => {
    expect(GRAMMAR_GROUPS.length).toBe(13);
    for (const group of GRAMMAR_GROUPS) {
      const guide = grammarGroupGuide(group.id);
      expect(guide, `${group.id} should have a mental-model guide`).toBeTruthy();
      if (!guide) throw new Error(`${group.id} should have a mental-model guide`);
      expect(guide.rows.length, `${group.id} should expose four comparison anchors`).toBe(4);
      expect(localizeGrammarValue(guide.title, "en")).toBeTruthy();
      expect(localizeGrammarValue(guide.title, "vi")).toBeTruthy();
    }
    expect(grammarGroupGuide("tenses-time")?.rows[2]?.formula).toBe("have/has + V3");
  });

  it("selected learning systems have deep lessons for every structure", () => {
    for (const groupId of [
      "tenses-time",
      "conditionals-wishes",
      "modals-auxiliaries",
      "verb-patterns",
      "passive-causative",
      "reported-speech",
    ]) {
      const missing = grammarGroupTopics(groupId)
        .filter((item) => !grammarLesson(item.id))
        .map((item) => item.id);
      expect(missing, `${groupId} has shallow-only topics: ${missing.join(", ")}`).toStrictEqual([]);
    }
  });

  it("grammar lesson search text includes formulas, aliases and mistakes across the full catalog", () => {
    expect(grammarLessonSearchText("present-perfect-continuous")).toMatch(/have been doing/i);
    expect(grammarLessonSearchText("third-conditional")).toMatch(/if had v3/i);
    expect(grammarLessonSearchText("wish-if-only")).toMatch(/wish past/i);
    expect(grammarLessonSearchText("must-have-to")).toMatch(/don't have to/i);
    expect(grammarLessonSearchText("few-little")).toMatch(/a few water/i);
    expect(grammarLessonSearchText("negative-inversion")).toMatch(/never have i/i);
  });

  it("every grammar topic is a complete learner lesson with no shallow fallback", () => {
    expect(Object.keys(GRAMMAR_LESSONS).length).toBe(GRAMMAR_TOPICS.length);
    expect(GRAMMAR_TOPICS.length).toBe(135);
    for (const topic of GRAMMAR_TOPICS) {
      const item = lessonFor(topic.id);
      expect(localizeGrammarValue(item.mentalModel, "en"), `${topic.id} missing English mental model`).toBeTruthy();
      expect(localizeGrammarValue(item.mentalModel, "vi"), `${topic.id} missing Vietnamese mental model`).toBeTruthy();
      expect(item.forms.length >= 1, `${topic.id} missing form/rule`).toBeTruthy();
      expect(item.uses.length >= 1, `${topic.id} missing usage guidance`).toBeTruthy();
      expect(item.comparisons.length >= 1, `${topic.id} missing comparison/decision guidance`).toBeTruthy();
      expect(item.mistakes.length >= 1, `${topic.id} missing common mistake`).toBeTruthy();
      expect(
        item.quickCheck?.prompt && item.quickCheck?.answer && item.quickCheck?.why,
        `${topic.id} missing quick check`,
      ).toBeTruthy();
    }
  });

  it("all learner explanations have both English and Vietnamese copy", () => {
    const bilingual = (value: unknown) =>
      Boolean(
        value &&
        typeof value === "object" &&
        String((value as { en?: unknown }).en || "").trim() &&
        String((value as { vi?: unknown }).vi || "").trim(),
      );
    for (const topic of GRAMMAR_TOPICS) {
      const item = lessonFor(topic.id);
      expect(bilingual(item.mentalModel), `${topic.id} mental model is not bilingual`).toBeTruthy();
      item.forms.forEach((entry, index) => {
        expect(bilingual(entry.label), `${topic.id} form ${index} label is not bilingual`).toBeTruthy();
        if (entry.note) expect(bilingual(entry.note), `${topic.id} form ${index} note is not bilingual`).toBeTruthy();
      });
      item.uses.forEach((entry, index) => {
        expect(
          bilingual(entry.title) && bilingual(entry.copy),
          `${topic.id} use ${index} is not bilingual`,
        ).toBeTruthy();
      });
      item.comparisons.forEach((entry, index) => {
        expect(
          bilingual(entry.title) && bilingual(entry.rule),
          `${topic.id} comparison ${index} is not bilingual`,
        ).toBeTruthy();
        if (entry.left?.meaning) {
          expect(
            bilingual(entry.left.meaning),
            `${topic.id} comparison ${index} left meaning is not bilingual`,
          ).toBeTruthy();
        }
        if (entry.right?.meaning) {
          expect(
            bilingual(entry.right.meaning),
            `${topic.id} comparison ${index} right meaning is not bilingual`,
          ).toBeTruthy();
        }
      });
      item.mistakes.forEach((entry, index) =>
        expect(bilingual(entry.why), `${topic.id} mistake ${index} explanation is not bilingual`).toBeTruthy(),
      );
      item.notes.forEach((entry, index) =>
        expect(bilingual(entry), `${topic.id} note ${index} is not bilingual`).toBeTruthy(),
      );
      expect(
        bilingual(item.quickCheck?.prompt) && bilingual(item.quickCheck?.why),
        `${topic.id} quick check is not bilingual`,
      ).toBeTruthy();
    }
  });

  it("few, a few, little, a little teaches the two-axis decision instead of a summary", () => {
    const item = lessonFor("few-little");
    expect(item.forms.map((entry) => entry.formula)).toStrictEqual([
      "few + plural countable noun",
      "a few + plural countable noun",
      "little + uncountable noun",
      "a little + uncountable noun",
    ]);
    expect(item.uses.length).toBe(2);
    expect(localizeGrammarValue(item.comparisons[0]?.rule, "en")).toMatch(/article a changes the viewpoint/i);
    expect(item.mistakes.some((entry) => entry.wrong.includes("a few water"))).toBeTruthy();
    expect(item.quickCheck?.answer).toBe("a little");
  });

  it("existing deep lessons are completed to the same learning contract", () => {
    const pastContinuous = lessonFor("past-continuous");
    const reportingPassive = lessonFor("reporting-passive");
    expect(pastContinuous.mistakes.length >= 1).toBeTruthy();
    expect(reportingPassive.uses.length >= 1).toBeTruthy();
    expect(reportingPassive.mistakes.length >= 1).toBeTruthy();
    expect(reportingPassive.quickCheck).toBeTruthy();
  });
});
