import { describe, expect, it } from "vitest";
import {
  GRAMMAR_GROUPS,
  GRAMMAR_LEVELS,
  GRAMMAR_SECTIONS,
  GRAMMAR_TOPICS,
  grammarCatalogStats,
  grammarGroupTopics,
  groupedGrammarTopics,
} from "./map";
import { filterGrammarTopics } from "./search";

describe("grammar map", () => {
  it("grammar catalog covers the practical system from A1 to C2", () => {
    const stats = grammarCatalogStats();
    expect(GRAMMAR_SECTIONS.length).toBe(16);
    expect(GRAMMAR_TOPICS.length).toBe(135);
    expect(stats.topics).toBe(135);
    expect(stats.sections).toBe(16);
    expect(GRAMMAR_LEVELS).toStrictEqual(["A1", "A2", "B1", "B2", "C1", "C2"]);
    for (const level of GRAMMAR_LEVELS) {
      expect((stats.byLevel[level] ?? 0) > 0, `missing ${level} grammar coverage`).toBeTruthy();
    }
    expect(new Set(GRAMMAR_TOPICS.map((item) => item.id)).size, "grammar topic ids must be unique").toBe(
      GRAMMAR_TOPICS.length,
    );
  });

  it("grammar hierarchy groups every topic exactly once by grammar system", () => {
    expect(GRAMMAR_GROUPS.length).toBe(13);
    const groupedIDs = GRAMMAR_GROUPS.flatMap((group) => group.subgroups.flatMap((subgroup) => subgroup.topicIds));
    expect(groupedIDs.length).toBe(GRAMMAR_TOPICS.length);
    expect(new Set(groupedIDs).size, "grammar hierarchy must not duplicate topics").toBe(GRAMMAR_TOPICS.length);
    expect(new Set(groupedIDs)).toStrictEqual(new Set(GRAMMAR_TOPICS.map((item) => item.id)));

    expect(GRAMMAR_GROUPS.find((item) => item.id === "tenses-time")?.subgroups.map((item) => item.id)).toStrictEqual([
      "present",
      "past",
      "future",
    ]);
    expect(
      GRAMMAR_GROUPS.find((item) => item.id === "conditionals-wishes")?.subgroups.map((item) => item.id),
    ).toStrictEqual(["conditionals", "wish-if-only", "would-rather-time"]);
    expect(grammarGroupTopics("conditionals-wishes", "wish-if-only").map((item) => item.id)).toStrictEqual([
      "wish-if-only",
    ]);
  });

  it("grammar search matches titles, explanations and patterns", () => {
    const perfect = filterGrammarTopics({ query: "present perfect" });
    expect(perfect.some((item) => item.id === "present-perfect")).toBeTruthy();
    expect(perfect.some((item) => item.id === "present-perfect-continuous")).toBeTruthy();

    const formula = filterGrammarTopics({ query: "past participle" });
    expect(formula.some((item) => item.id === "modal-perfects")).toBeTruthy();
    expect(formula.some((item) => item.id === "past-participles")).toBeTruthy();
  });

  it("grammar filters combine level and section without fabricating progress", () => {
    const b1Conditionals = filterGrammarTopics({ level: "B1", sectionId: "conditionals" });
    expect(b1Conditionals.map((item) => item.id)).toStrictEqual([
      "second-conditional",
      "third-conditional",
      "wish-if-only",
    ]);

    const grouped = groupedGrammarTopics(b1Conditionals);
    expect(grouped.length).toBe(1);
    expect(grouped[0]?.id).toBe("conditionals");
    expect(grouped[0]?.topics.length).toBe(3);
  });
});
