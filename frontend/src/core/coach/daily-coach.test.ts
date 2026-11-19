import { describe, expect, it } from "vitest";
import {
  buildDailyFocus,
  coachStudyAnchor,
  completionCoachCards,
  focusBucket,
  focusRoute,
  selectCoachReadingPick,
  visibleCoachCards,
} from "./daily-coach";

describe("daily coach", () => {
  it("daily coach always keeps scheduled study ahead of adaptive recovery", () => {
    const plan = buildDailyFocus({
      home: { due_count: 3, new_available: 5 },
      mistakes: [
        { domain: "GRAMMAR", target_key: "present-perfect", attempts: 3, mistakes: 2, recent_wrong: 2 },
        { domain: "PRONUNCIATION", target_key: "theta", attempts: 2, mistakes: 2, recent_wrong: 2 },
        { domain: "VOCABULARY", target_key: "recall:policy", attempts: 2, mistakes: 1, recent_wrong: 1 },
      ],
      labelForMistake: (item) => item.target_key ?? "",
    });
    expect(coachStudyAnchor(plan)).toStrictEqual({ kind: "study", subtype: "due", count: 3, href: "#/review" });
    expect(visibleCoachCards(plan).length, "scheduled study should cap recovery to two follow-ups").toBe(2);
    expect(new Set(visibleCoachCards(plan).map((item) => (item.kind === "recovery" ? item.bucket : "")))).toStrictEqual(
      new Set(["structure", "listening"]),
    );
  });

  it("new words stay optional and do not masquerade as scheduled study", () => {
    const plan = buildDailyFocus({
      home: { due_count: 0, new_available: 5 },
      mistakes: [
        { domain: "GRAMMAR", target_key: "present-perfect", attempts: 2, mistakes: 2, recent_wrong: 2 },
        { domain: "LISTENING", target_key: "dictation:articles", attempts: 3, mistakes: 2, recent_wrong: 1 },
      ],
      labelForMistake: (item) => item.target_key ?? "",
    });
    expect(coachStudyAnchor(plan)).toBe(null);
    expect(visibleCoachCards(plan).length).toBe(2);
  });

  it("when the review queue is clear the coach can surface three distinct recovery skills", () => {
    const plan = buildDailyFocus({
      home: { due_count: 0, new_available: 0 },
      mistakes: [
        { domain: "WRITING", target_key: "transform:passive-past", attempts: 2, mistakes: 2, recent_wrong: 2 },
        { domain: "LISTENING", target_key: "dictation:articles", attempts: 3, mistakes: 2, recent_wrong: 1 },
        { domain: "WRITING", target_key: "word:policy", attempts: 2, mistakes: 1, recent_wrong: 1 },
      ],
      labelForMistake: (item) => item.target_key ?? "",
    });
    expect(coachStudyAnchor(plan)).toBe(null);
    expect(plan.map((item) => (item.kind === "recovery" ? item.bucket : ""))).toStrictEqual([
      "structure",
      "listening",
      "production",
    ]);
  });

  it("daily coach deduplicates mistakes into learner-facing skill buckets", () => {
    const plan = buildDailyFocus({
      mistakes: [
        { domain: "GRAMMAR", target_key: "present-perfect", attempts: 2, mistakes: 2, recent_wrong: 2 },
        { domain: "WRITING", target_key: "transform:passive-past", attempts: 2, mistakes: 2, recent_wrong: 2 },
        { domain: "PRONUNCIATION", target_key: "theta", attempts: 2, mistakes: 1, recent_wrong: 1 },
      ],
      labelForMistake: (item) => item.target_key ?? "",
    });
    const bucketOf = (item: (typeof plan)[number]) => (item.kind === "recovery" ? item.bucket : "");
    expect(plan.filter((item) => bucketOf(item) === "structure").length).toBe(1);
    expect(plan.filter((item) => bucketOf(item) === "listening").length).toBe(1);
  });

  it("completion state keeps optional learning short and preserves fresh input", () => {
    const cards = [
      { kind: "recovery", bucket: "structure", label: "Present perfect" },
      { kind: "recovery", bucket: "listening", label: "Dictation" },
      { kind: "recovery", bucket: "speaking", label: "Future plan" },
      { kind: "reading", title: "Fresh story" },
    ];
    expect(completionCoachCards(cards)).toStrictEqual([cards[0], cards[3]]);
  });

  it("reading is a final input action, not a fake weakness signal", () => {
    const digest = {
      articles: [
        { id: "2", title: "Second story", recommended_rank: 2, source_name: "Source B" },
        { id: "1", title: "Best story", recommended_rank: 1, source_name: "Source A" },
      ],
    };
    const pick = selectCoachReadingPick(digest);
    expect(pick?.title).toBe("Best story");
    const plan = buildDailyFocus({ home: { due_count: 1 }, readingPick: pick });
    const last = plan.at(-1);
    expect(last?.kind).toBe("reading");
    expect(last?.kind === "reading" ? last.title : undefined).toBe("Best story");
  });

  it("focus routes follow where the learner can actually recover the skill", () => {
    expect(focusBucket({ domain: "WRITING", target_key: "transform:wish-present" })).toBe("structure");
    expect(focusRoute({ domain: "WRITING", target_key: "transform:wish-present" })).toBe("#/grammar?tab=produce");
    expect(focusRoute({ domain: "GRAMMAR", target_key: "present-perfect" })).toBe("#/grammar?tab=practice");
    expect(focusRoute({ domain: "LISTENING", target_key: "pair:theta-s" })).toBe("#/ipa?tab=listening");
    expect(focusRoute({ domain: "PRONUNCIATION", target_key: "theta" })).toBe("#/ipa?tab=practice");
    expect(focusRoute({ domain: "SPEAKING", target_key: "speak:future-plan" })).toBe("#/ipa?tab=speaking");
    expect(focusRoute({ domain: "VOCABULARY", target_key: "recall:policy" })).toBe("#/library");
  });
});
