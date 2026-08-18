import test from "node:test";
import assert from "node:assert/strict";
import { articleExpressionSelection, groupedReadingArticles, readingLearningCue, readingRecommendedPicks, readingTopicSummaries, readingTopPicks, readingTopics, readingSavedExpressionIDs } from "../lib/reading-ui.js";

test("Today’s Reading builds live topic summaries without a fixed taxonomy", () => {
  const articles = [
    { id: "e1", topic: "Energy Transition", topics: ["Energy Transition", "Climate"], title: "Grid investment rises", recommended_rank: 1, expressions: [{ text: "ramp up" }, { text: "under pressure" }] },
    { id: "s", topic: "Semiconductors", topics: ["Semiconductors"], title: "Chip demand grows", recommended_rank: 2, expressions: [{ text: "soaring demand" }] },
    { id: "e2", topic: "Energy Transition", topics: ["Energy Transition"], title: "Battery costs fall", recommended_rank: 0, expressions: [{ text: "ramp up" }, { text: "fall short" }] }
  ];
  assert.deepEqual(readingTopics(articles), ["Energy Transition", "Climate", "Semiconductors"]);
  assert.deepEqual(readingTopicSummaries(articles).map(({ topic, articleCount, expressionCount }) => ({ topic, articleCount, expressionCount })), [
    { topic: "Energy Transition", articleCount: 2, expressionCount: 3 },
    { topic: "Climate", articleCount: 1, expressionCount: 2 },
    { topic: "Semiconductors", articleCount: 1, expressionCount: 1 }
  ]);
  assert.deepEqual(readingTopPicks(articles).map((item) => item.id), ["e1", "s"]);
  assert.deepEqual(groupedReadingArticles(articles, "all").map((group) => group.topic), ["Energy Transition", "Semiconductors"]);
  assert.deepEqual(groupedReadingArticles(articles, "Energy Transition")[0].articles.map((item) => item.id), ["e1", "e2"]);
  assert.deepEqual(groupedReadingArticles(articles, "Climate").map((group) => ({ topic: group.topic, ids: group.articles.map((item) => item.id) })), [{ topic: "Climate", ids: ["e1"] }]);
});

test("Today’s Reading turns internal ranking evidence into learner-facing cues", () => {
  assert.equal(readingLearningCue({ english_score: 9, reading_minutes: 7, expressions: [{}, {}, {}] }), "richPhrasing");
  assert.equal(readingLearningCue({ english_score: 8, reading_minutes: 6, expressions: [] }), "strongLearning");
  assert.equal(readingLearningCue({ english_score: 6, reading_minutes: 4, expressions: [] }), "focusedRead");
  assert.equal(readingLearningCue({ english_score: 6, reading_minutes: 8, expressions: [] }), "goodPractice");
});

test("Today’s Reading keeps a recommended starting point inside a narrowed topic", () => {
  const articles = [
    { id: "later", recommended_rank: 7 },
    { id: "best", recommended_rank: 2 },
    { id: "unranked", recommended_rank: 0 }
  ];
  assert.deepEqual(readingRecommendedPicks(articles, 2).map((item) => item.id), ["best", "later"]);
  assert.deepEqual(readingRecommendedPicks([{ id: "only-unranked" }], 1).map((item) => item.id), ["only-unranked"]);
});

test("Today’s Reading expression selection returns only explicit choices", () => {
  const expressions = [{ id: "a", text: "under pressure" }, { id: "b", text: "outlook" }];
  assert.deepEqual(articleExpressionSelection(expressions, new Set(["b"])), [expressions[1]]);
});


test("Today’s Reading prefers canonical server topic IDs and avoids duplicate All-view articles", () => {
  const articles = [
    { id: "a", topic: "Technology", topics: ["Technology"], topic_ids: ["topic-ai", "topic-policy"], title: "AI chips rise", expressions: [{ text: "ramp up" }] },
    { id: "b", topic: "Policy", topics: ["Policy"], topic_ids: ["topic-policy"], title: "Policy vote", expressions: [{ text: "under pressure" }] },
    { id: "c", topic: "Energy", topics: ["Energy"], topic_ids: ["topic-energy"], title: "Oil falls", expressions: [] }
  ];
  const serverTopics = [
    { id: "topic-ai", label: "AI & Chips", article_ids: ["a"], event_ids: ["e1"], source_ids: ["cnbc", "wire"], article_count: 1, event_count: 1, source_count: 2, expression_count: 1, rank: 1 },
    { id: "topic-policy", label: "Policy", article_ids: ["a", "b"], event_ids: ["e1", "e2"], source_ids: ["cnbc", "bbc"], article_count: 2, event_count: 2, source_count: 2, expression_count: 2, rank: 2 },
    { id: "topic-energy", label: "Energy", article_ids: ["c"], event_ids: ["e3"], source_ids: ["reuters"], article_count: 1, event_count: 1, source_count: 1, expression_count: 0, rank: 3 }
  ];

  assert.deepEqual(readingTopics(articles, serverTopics), ["topic-ai", "topic-policy", "topic-energy"]);
  assert.deepEqual(readingTopicSummaries(articles, serverTopics).map(({ key, topic, eventCount, sourceCount, articleCount }) => ({ key, topic, eventCount, sourceCount, articleCount })), [
    { key: "topic-ai", topic: "AI & Chips", eventCount: 1, sourceCount: 2, articleCount: 1 },
    { key: "topic-policy", topic: "Policy", eventCount: 2, sourceCount: 2, articleCount: 2 },
    { key: "topic-energy", topic: "Energy", eventCount: 1, sourceCount: 1, articleCount: 1 }
  ]);

  const allGroups = groupedReadingArticles(articles, "all", serverTopics);
  assert.deepEqual(allGroups.map((group) => ({ topic: group.topic, label: group.label, ids: group.articles.map((article) => article.id) })), [
    { topic: "topic-ai", label: "AI & Chips", ids: ["a"] },
    { topic: "topic-policy", label: "Policy", ids: ["b"] },
    { topic: "topic-energy", label: "Energy", ids: ["c"] }
  ]);
  assert.deepEqual(groupedReadingArticles(articles, "topic-policy", serverTopics)[0].articles.map((article) => article.id), ["a", "b"]);
});

test("Today’s Reading falls back to article categories without exposing synthetic Latest", () => {
  const articles = [
    { id: "a", topic: "Climate", topics: ["Climate"], title: "Grid story", expressions: [] },
    { id: "b", topic: "Latest", topics: ["Latest"], title: "Legacy fallback", expressions: [] },
    { id: "c", topic: "", topics: [], title: "Unassigned", expressions: [] }
  ];
  assert.deepEqual(readingTopics(articles, []), ["Climate"]);
  assert.deepEqual(readingTopics(articles, [{ id: "", label: "Broken" }, { id: "legacy", label: "Latest" }]), ["Climate"]);
  assert.deepEqual(groupedReadingArticles(articles, "Climate", [])[0].articles.map((article) => article.id), ["a"]);
  const groups = groupedReadingArticles(articles, "all", []);
  assert.deepEqual(groups.map(({ topic, label, articles: items }) => ({ topic, label, ids: items.map((item) => item.id) })), [
    { topic: "Climate", label: "Climate", ids: ["a"] },
    { topic: "__unassigned__", label: "", ids: ["b", "c"] }
  ]);
});


test("Today’s Reading backend learner overlay marks already-saved expressions", () => {
  assert.deepEqual(readingSavedExpressionIDs({ expressions: [
    { id: "a", saved: true },
    { id: "b", saved: false },
    { id: "", saved: true },
    { id: "c" }
  ] }), ["a"]);
});
