import { describe, expect, it } from "vitest";
import { GRAMMAR_TOPICS } from "../grammar/map";
import { GRAMMAR_PRACTICE, grammarPracticeForTopic, rankedGrammarPractice } from "../grammar/practice";
import { IPA_LISTEN_PRACTICE } from "../ipa/map";
import { GRAMMAR_TRANSFORMS, grammarTransformsForTopic } from "../practice/production";
import { mistakePriority, practiceEvent, rankByMistakes } from "./signals";

describe("learning signals", () => {
  it("practice event keeps only bounded product evidence", () => {
    const event = practiceEvent({
      domain: "GRAMMAR",
      activity: "MULTIPLE_CHOICE",
      targetKey: "present-perfect",
      contrastKey: "past-simple",
      correct: false,
      durationMS: 900,
      metadata: { exercise_id: "pp-vs-past-1" },
    });
    expect(event.domain).toBe("GRAMMAR");
    expect(event.target_key).toBe("present-perfect");
    expect(event.correct).toBe(false);
    expect(event.duration_ms).toBe(900);
    expect(event.metadata.exercise_id).toBe("pp-vs-past-1");
  });

  it("recent repeated mistakes outrank older or recovered skills", () => {
    expect(
      mistakePriority({ attempts: 3, mistakes: 2, recent_wrong: 2 }) >
        mistakePriority({ attempts: 10, mistakes: 5, recent_wrong: 0 }),
    ).toBeTruthy();
    const ranked = rankByMistakes(
      IPA_LISTEN_PRACTICE,
      [{ target_key: "theta", attempts: 2, mistakes: 2, recent_wrong: 2 }],
      (item) => item.answerId,
    );
    expect(ranked[0]?.answerId).toBe("theta");
    expect(ranked[0]?.contrastId).toBe("s");
  });

  it("grammar practice is valid and adapts by grammar target", () => {
    expect(GRAMMAR_PRACTICE.length).toBe(20);
    expect(new Set(GRAMMAR_PRACTICE.map((item) => item.id)).size).toBe(GRAMMAR_PRACTICE.length);
    for (const item of GRAMMAR_PRACTICE) {
      expect(item.choices.includes(item.answer), `${item.id} answer is not a choice`).toBeTruthy();
      expect(
        item.topicId && item.explanation?.en && item.explanation?.vi,
        `${item.id} lacks learner feedback`,
      ).toBeTruthy();
    }
    const ranked = rankedGrammarPractice([{ target_key: "wish-if-only", attempts: 3, mistakes: 2, recent_wrong: 2 }]);
    expect(ranked[0]?.topicId).toBe("wish-if-only");
  });

  it("grammar practice and production always point to canonical lessons", () => {
    const ids = new Set(GRAMMAR_TOPICS.map((item) => item.id));
    for (const item of GRAMMAR_PRACTICE) {
      expect(ids.has(item.topicId), `${item.id} points to missing lesson ${item.topicId}`).toBeTruthy();
    }
    for (const item of GRAMMAR_TRANSFORMS) {
      expect(ids.has(item.topicId), `${item.id} points to missing lesson ${item.topicId}`).toBeTruthy();
    }
    expect(grammarPracticeForTopic("passive-present")[0]?.topicId).toBe("passive-basics");
    expect(grammarTransformsForTopic("passive-past")[0]?.topicId).toBe("passive-tenses");
  });
});
