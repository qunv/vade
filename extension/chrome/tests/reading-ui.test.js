import test from "node:test";
import assert from "node:assert/strict";
import { articleExpressionSelection, groupedReadingArticles, readingTopPicks, readingTopics } from "../lib/reading-ui.js";

test("Today’s Reading helpers keep editorial ranking and deterministic topic order", () => {
  const articles = [
    { id: "m", topic: "Markets", recommended_rank: 2 },
    { id: "t", topic: "Technology", recommended_rank: 1 },
    { id: "b", topic: "Business", recommended_rank: 0 }
  ];
  assert.deepEqual(readingTopics(articles), ["Technology", "Markets", "Business"]);
  assert.deepEqual(readingTopPicks(articles).map((item) => item.id), ["t", "m"]);
  assert.deepEqual(groupedReadingArticles(articles, "all").map((group) => group.topic), ["Technology", "Markets", "Business"]);
  assert.deepEqual(groupedReadingArticles(articles, "Markets")[0].articles.map((item) => item.id), ["m"]);
});

test("Today’s Reading expression selection returns only explicit choices", () => {
  const expressions = [{ id: "a", text: "under pressure" }, { id: "b", text: "outlook" }];
  assert.deepEqual(articleExpressionSelection(expressions, new Set(["b"])), [expressions[1]]);
});
