import test from "node:test";
import assert from "node:assert/strict";
import { articleExpressionSelection, groupedReadingArticles, readingTopicSummaries, readingTopPicks, readingTopics } from "../lib/reading-ui.js";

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

test("Today’s Reading expression selection returns only explicit choices", () => {
  const expressions = [{ id: "a", text: "under pressure" }, { id: "b", text: "outlook" }];
  assert.deepEqual(articleExpressionSelection(expressions, new Set(["b"])), [expressions[1]]);
});
