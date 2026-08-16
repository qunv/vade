export function readingTopicSummaries(articles = []) {
  const summaries = new Map();
  const items = Array.isArray(articles) ? articles : [];
  for (let index = 0; index < items.length; index += 1) {
    const article = items[index];
    for (const topic of articleTopics(article)) {
      let summary = summaries.get(topic);
      if (!summary) {
        summary = { topic, articleCount: 0, expressionCount: 0, leadTitle: String(article?.title || ""), firstIndex: index, expressions: new Set() };
        summaries.set(topic, summary);
      }
      summary.articleCount += 1;
      for (const expression of Array.isArray(article?.expressions) ? article.expressions : []) {
        const text = String(expression?.text || "").replace(/\s+/g, " ").trim().toLocaleLowerCase();
        if (text) summary.expressions.add(text);
      }
    }
  }
  return [...summaries.values()]
    .map((summary) => ({
      topic: summary.topic,
      articleCount: summary.articleCount,
      expressionCount: summary.expressions.size,
      leadTitle: summary.leadTitle,
      firstIndex: summary.firstIndex
    }))
    .sort((left, right) => right.articleCount - left.articleCount || left.firstIndex - right.firstIndex || left.topic.localeCompare(right.topic));
}

export function readingTopics(articles = []) {
  return readingTopicSummaries(articles).map((summary) => summary.topic);
}

export function groupedReadingArticles(articles = [], selectedTopic = "all") {
  const items = Array.isArray(articles) ? articles : [];
  const filtered = selectedTopic === "all" ? items : items.filter((article) => articleTopics(article).includes(selectedTopic));
  const groups = new Map();
  for (const article of filtered) {
    const topic = selectedTopic === "all" ? articleTopics(article)[0] : selectedTopic;
    if (!groups.has(topic)) groups.set(topic, []);
    groups.get(topic).push(article);
  }
  const topicOrder = new Map(readingTopics(filtered).map((topic, index) => [topic, index]));
  return [...groups.entries()]
    .sort(([left], [right]) => (topicOrder.get(left) ?? Number.MAX_SAFE_INTEGER) - (topicOrder.get(right) ?? Number.MAX_SAFE_INTEGER))
    .map(([topic, values]) => ({ topic, articles: values }));
}

export function readingTopPicks(articles = [], limit = 3) {
  return (Array.isArray(articles) ? articles : [])
    .filter((article) => Number(article?.recommended_rank || 0) > 0)
    .sort((left, right) => Number(left.recommended_rank) - Number(right.recommended_rank))
    .slice(0, Math.max(0, Number(limit) || 0));
}

export function articleExpressionSelection(expressions = [], selected = new Set()) {
  return (Array.isArray(expressions) ? expressions : []).filter((expression) => selected.has(String(expression?.id || "")));
}

function articleTopics(article) {
  const values = Array.isArray(article?.topics) && article.topics.length ? article.topics : [article?.topic || "Latest"];
  const out = [];
  const seen = new Set();
  for (const raw of values) {
    const value = String(raw || "").trim() || "Latest";
    const key = value.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out.length ? out : ["Latest"];
}
