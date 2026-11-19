import { describe, expect, it } from "vitest";
import {
  articleExpressionSelection,
  groupedReadingArticles,
  readingLearningCue,
  readingRecommendedPicks,
  readingSavedExpressionIDs,
  readingTopPicks,
  readingTopicSummaries,
  readingTopics,
  type ReadingArticle,
  type ReadingServerTopic,
} from "./reading-ui";

describe("reading UI", () => {
  it("Today’s Reading builds live topic summaries without a fixed taxonomy", () => {
    const articles: ReadingArticle[] = [
      {
        id: "e1",
        topic: "Energy Transition",
        topics: ["Energy Transition", "Climate"],
        title: "Grid investment rises",
        recommended_rank: 1,
        expressions: [{ text: "ramp up" }, { text: "under pressure" }],
      },
      {
        id: "s",
        topic: "Semiconductors",
        topics: ["Semiconductors"],
        title: "Chip demand grows",
        recommended_rank: 2,
        expressions: [{ text: "soaring demand" }],
      },
      {
        id: "e2",
        topic: "Energy Transition",
        topics: ["Energy Transition"],
        title: "Battery costs fall",
        recommended_rank: 0,
        expressions: [{ text: "ramp up" }, { text: "fall short" }],
      },
    ];
    expect(readingTopics(articles)).toStrictEqual(["Energy Transition", "Climate", "Semiconductors"]);
    expect(
      readingTopicSummaries(articles).map(({ topic, articleCount, expressionCount }) => ({
        topic,
        articleCount,
        expressionCount,
      })),
    ).toStrictEqual([
      { topic: "Energy Transition", articleCount: 2, expressionCount: 3 },
      { topic: "Climate", articleCount: 1, expressionCount: 2 },
      { topic: "Semiconductors", articleCount: 1, expressionCount: 1 },
    ]);
    expect(readingTopPicks(articles).map((item) => item.id)).toStrictEqual(["e1", "s"]);
    expect(groupedReadingArticles(articles, "all").map((group) => group.topic)).toStrictEqual([
      "Energy Transition",
      "Semiconductors",
    ]);
    expect(groupedReadingArticles(articles, "Energy Transition")[0]?.articles.map((item) => item.id)).toStrictEqual([
      "e1",
      "e2",
    ]);
    expect(
      groupedReadingArticles(articles, "Climate").map((group) => ({
        topic: group.topic,
        ids: group.articles.map((item) => item.id),
      })),
    ).toStrictEqual([{ topic: "Climate", ids: ["e1"] }]);
  });

  it("Today’s Reading turns internal ranking evidence into learner-facing cues", () => {
    expect(readingLearningCue({ english_score: 9, reading_minutes: 7, expressions: [{}, {}, {}] })).toBe(
      "richPhrasing",
    );
    expect(readingLearningCue({ english_score: 8, reading_minutes: 6, expressions: [] })).toBe("strongLearning");
    expect(readingLearningCue({ english_score: 6, reading_minutes: 4, expressions: [] })).toBe("focusedRead");
    expect(readingLearningCue({ english_score: 6, reading_minutes: 8, expressions: [] })).toBe("goodPractice");
  });

  it("Today’s Reading keeps a recommended starting point inside a narrowed topic", () => {
    const articles = [
      { id: "later", recommended_rank: 7 },
      { id: "best", recommended_rank: 2 },
      { id: "unranked", recommended_rank: 0 },
    ];
    expect(readingRecommendedPicks(articles, 2).map((item) => item.id)).toStrictEqual(["best", "later"]);
    expect(readingRecommendedPicks([{ id: "only-unranked" }], 1).map((item) => item.id)).toStrictEqual([
      "only-unranked",
    ]);
  });

  it("Today’s Reading expression selection returns only explicit choices", () => {
    const expressions = [
      { id: "a", text: "under pressure" },
      { id: "b", text: "outlook" },
    ];
    expect(articleExpressionSelection(expressions, new Set(["b"]))).toStrictEqual([expressions[1]]);
  });

  it("Today’s Reading prefers canonical server topic IDs and avoids duplicate All-view articles", () => {
    const articles: ReadingArticle[] = [
      {
        id: "a",
        topic: "Technology",
        topics: ["Technology"],
        topic_ids: ["topic-ai", "topic-policy"],
        title: "AI chips rise",
        expressions: [{ text: "ramp up" }],
      },
      {
        id: "b",
        topic: "Policy",
        topics: ["Policy"],
        topic_ids: ["topic-policy"],
        title: "Policy vote",
        expressions: [{ text: "under pressure" }],
      },
      {
        id: "c",
        topic: "Energy",
        topics: ["Energy"],
        topic_ids: ["topic-energy"],
        title: "Oil falls",
        expressions: [],
      },
    ];
    const serverTopics: ReadingServerTopic[] = [
      {
        id: "topic-ai",
        label: "AI & Chips",
        article_ids: ["a"],
        event_ids: ["e1"],
        source_ids: ["cnbc", "wire"],
        article_count: 1,
        event_count: 1,
        source_count: 2,
        expression_count: 1,
        rank: 1,
      },
      {
        id: "topic-policy",
        label: "Policy",
        article_ids: ["a", "b"],
        event_ids: ["e1", "e2"],
        source_ids: ["cnbc", "bbc"],
        article_count: 2,
        event_count: 2,
        source_count: 2,
        expression_count: 2,
        rank: 2,
      },
      {
        id: "topic-energy",
        label: "Energy",
        article_ids: ["c"],
        event_ids: ["e3"],
        source_ids: ["reuters"],
        article_count: 1,
        event_count: 1,
        source_count: 1,
        expression_count: 0,
        rank: 3,
      },
    ];

    expect(readingTopics(articles, serverTopics)).toStrictEqual(["topic-ai", "topic-policy", "topic-energy"]);
    expect(
      readingTopicSummaries(articles, serverTopics).map(({ key, topic, eventCount, sourceCount, articleCount }) => ({
        key,
        topic,
        eventCount,
        sourceCount,
        articleCount,
      })),
    ).toStrictEqual([
      { key: "topic-ai", topic: "AI & Chips", eventCount: 1, sourceCount: 2, articleCount: 1 },
      { key: "topic-policy", topic: "Policy", eventCount: 2, sourceCount: 2, articleCount: 2 },
      { key: "topic-energy", topic: "Energy", eventCount: 1, sourceCount: 1, articleCount: 1 },
    ]);

    const allGroups = groupedReadingArticles(articles, "all", serverTopics);
    expect(
      allGroups.map((group) => ({
        topic: group.topic,
        label: group.label,
        ids: group.articles.map((article) => article.id),
      })),
    ).toStrictEqual([
      { topic: "topic-ai", label: "AI & Chips", ids: ["a"] },
      { topic: "topic-policy", label: "Policy", ids: ["b"] },
      { topic: "topic-energy", label: "Energy", ids: ["c"] },
    ]);
    expect(
      groupedReadingArticles(articles, "topic-policy", serverTopics)[0]?.articles.map((article) => article.id),
    ).toStrictEqual(["a", "b"]);
  });

  it("Today’s Reading falls back to article categories without exposing synthetic Latest", () => {
    const articles: ReadingArticle[] = [
      { id: "a", topic: "Climate", topics: ["Climate"], title: "Grid story", expressions: [] },
      { id: "b", topic: "Latest", topics: ["Latest"], title: "Legacy fallback", expressions: [] },
      { id: "c", topic: "", topics: [], title: "Unassigned", expressions: [] },
    ];
    expect(readingTopics(articles, [])).toStrictEqual(["Climate"]);
    expect(
      readingTopics(articles, [
        { id: "", label: "Broken" },
        { id: "legacy", label: "Latest" },
      ]),
    ).toStrictEqual(["Climate"]);
    expect(groupedReadingArticles(articles, "Climate", [])[0]?.articles.map((article) => article.id)).toStrictEqual([
      "a",
    ]);
    const groups = groupedReadingArticles(articles, "all", []);
    expect(
      groups.map(({ topic, label, articles: items }) => ({ topic, label, ids: items.map((item) => item.id) })),
    ).toStrictEqual([
      { topic: "Climate", label: "Climate", ids: ["a"] },
      { topic: "__unassigned__", label: "", ids: ["b", "c"] },
    ]);
  });

  it("Today’s Reading backend learner overlay marks already-saved expressions", () => {
    expect(
      readingSavedExpressionIDs({
        expressions: [{ id: "a", saved: true }, { id: "b", saved: false }, { id: "", saved: true }, { id: "c" }],
      }),
    ).toStrictEqual(["a"]);
  });
});
