import test from "node:test";
import assert from "node:assert/strict";
import {
  GRAMMAR_GROUPS,
  GRAMMAR_LEVELS,
  GRAMMAR_SECTIONS,
  GRAMMAR_TOPICS,
  filterGrammarTopics,
  grammarCatalogStats,
  grammarGroupTopics,
  groupedGrammarTopics
} from "../lib/grammar-map.js";

test("grammar catalog covers the practical system from A1 to C2", () => {
  const stats = grammarCatalogStats();
  assert.equal(GRAMMAR_SECTIONS.length, 16);
  assert.equal(GRAMMAR_TOPICS.length, 135);
  assert.equal(stats.topics, 135);
  assert.equal(stats.sections, 16);
  assert.deepEqual(GRAMMAR_LEVELS, ["A1", "A2", "B1", "B2", "C1", "C2"]);
  for (const level of GRAMMAR_LEVELS) assert(stats.byLevel[level] > 0, `missing ${level} grammar coverage`);
  assert.equal(new Set(GRAMMAR_TOPICS.map((item) => item.id)).size, GRAMMAR_TOPICS.length, "grammar topic ids must be unique");
});

test("grammar hierarchy groups every topic exactly once by grammar system", () => {
  assert.equal(GRAMMAR_GROUPS.length, 13);
  const groupedIDs = GRAMMAR_GROUPS.flatMap((group) => group.subgroups.flatMap((subgroup) => subgroup.topicIds));
  assert.equal(groupedIDs.length, GRAMMAR_TOPICS.length);
  assert.equal(new Set(groupedIDs).size, GRAMMAR_TOPICS.length, "grammar hierarchy must not duplicate topics");
  assert.deepEqual(new Set(groupedIDs), new Set(GRAMMAR_TOPICS.map((item) => item.id)));

  assert.deepEqual(GRAMMAR_GROUPS.find((item) => item.id === "tenses-time").subgroups.map((item) => item.id), ["present", "past", "future"]);
  assert.deepEqual(GRAMMAR_GROUPS.find((item) => item.id === "conditionals-wishes").subgroups.map((item) => item.id), ["conditionals", "wish-if-only", "would-rather-time"]);
  assert.deepEqual(grammarGroupTopics("conditionals-wishes", "wish-if-only").map((item) => item.id), ["wish-if-only"]);
});

test("grammar search matches titles, explanations and patterns", () => {
  const perfect = filterGrammarTopics({ query: "present perfect" });
  assert(perfect.some((item) => item.id === "present-perfect"));
  assert(perfect.some((item) => item.id === "present-perfect-continuous"));

  const formula = filterGrammarTopics({ query: "past participle" });
  assert(formula.some((item) => item.id === "modal-perfects"));
  assert(formula.some((item) => item.id === "past-participles"));
});

test("grammar filters combine level and section without fabricating progress", () => {
  const b1Conditionals = filterGrammarTopics({ level: "B1", sectionId: "conditionals" });
  assert.deepEqual(b1Conditionals.map((item) => item.id), ["second-conditional", "third-conditional", "wish-if-only"]);

  const grouped = groupedGrammarTopics(b1Conditionals);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].id, "conditionals");
  assert.equal(grouped[0].topics.length, 3);
});
