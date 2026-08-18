export function readingTopicSummaries(articles = [], serverTopics = []) {
  const items = Array.isArray(articles) ? articles : [];
  const topics = validServerTopics(serverTopics);
  if (topics.length) {
    const articleById = new Map(items.map((article) => [String(article?.id || ""), article]));
    return topics
      .map((topic, index) => {
        const articleIds = uniqueStrings(topic?.article_ids);
        const firstArticle = articleIds.map((id) => articleById.get(id)).find(Boolean);
        return {
          key: String(topic.id),
          topicId: String(topic.id),
          topic: visibleTopicLabel(topic.label),
          articleCount: boundedCount(topic.article_count, articleIds.length),
          eventCount: boundedCount(topic.event_count, uniqueStrings(topic.event_ids).length),
          sourceCount: boundedCount(topic.source_count, uniqueStrings(topic.source_ids).length),
          expressionCount: boundedCount(topic.expression_count, countTopicExpressions(articleIds, articleById)),
          leadTitle: String(firstArticle?.title || ""),
          firstIndex: index,
          rank: boundedCount(topic.rank, index + 1)
        };
      })
      .filter((summary) => summary.topic)
      .sort((left, right) => left.rank - right.rank || right.eventCount - left.eventCount || left.topic.localeCompare(right.topic) || left.key.localeCompare(right.key));
  }

  const summaries = new Map();
  for (let index = 0; index < items.length; index += 1) {
    const article = items[index];
    for (const topic of articleTopics(article)) {
      let summary = summaries.get(topic);
      if (!summary) {
        summary = { key: topic, topic, articleCount: 0, eventCount: 0, sourceCount: 0, expressionCount: 0, leadTitle: String(article?.title || ""), firstIndex: index, expressions: new Set() };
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
      key: summary.key,
      topic: summary.topic,
      articleCount: summary.articleCount,
      eventCount: summary.eventCount,
      sourceCount: summary.sourceCount,
      expressionCount: summary.expressions.size,
      leadTitle: summary.leadTitle,
      firstIndex: summary.firstIndex
    }))
    .sort((left, right) => right.articleCount - left.articleCount || left.firstIndex - right.firstIndex || left.topic.localeCompare(right.topic));
}

export function readingTopics(articles = [], serverTopics = []) {
  return readingTopicSummaries(articles, serverTopics).map((summary) => summary.key);
}

export function groupedReadingArticles(articles = [], selectedTopic = "all", serverTopics = []) {
  const items = Array.isArray(articles) ? articles : [];
  const topics = validServerTopics(serverTopics);
  if (topics.length) {
    const summaries = readingTopicSummaries(items, topics);
    const labelById = new Map(summaries.map((summary) => [summary.key, summary.topic]));
    const order = new Map(summaries.map((summary, index) => [summary.key, index]));
    const filtered = selectedTopic === "all" ? items : items.filter((article) => articleTopicIDs(article).includes(selectedTopic));
    const groups = new Map();
    for (const article of filtered) {
      const key = selectedTopic === "all" ? (articleTopicIDs(article)[0] || "unassigned") : selectedTopic;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(article);
    }
    return [...groups.entries()]
      .sort(([left], [right]) => (order.get(left) ?? Number.MAX_SAFE_INTEGER) - (order.get(right) ?? Number.MAX_SAFE_INTEGER) || left.localeCompare(right))
      .map(([topic, values]) => ({ topic, label: labelById.get(topic) || "", articles: values }));
  }

  const filtered = selectedTopic === "all" ? items : items.filter((article) => articleTopics(article).includes(selectedTopic));
  const groups = new Map();
  for (const article of filtered) {
    const topic = selectedTopic === "all" ? (articleTopics(article)[0] || "__unassigned__") : selectedTopic;
    if (!groups.has(topic)) groups.set(topic, []);
    groups.get(topic).push(article);
  }
  const topicOrder = new Map(readingTopics(filtered).map((topic, index) => [topic, index]));
  return [...groups.entries()]
    .sort(([left], [right]) => (topicOrder.get(left) ?? Number.MAX_SAFE_INTEGER) - (topicOrder.get(right) ?? Number.MAX_SAFE_INTEGER))
    .map(([topic, values]) => ({ topic, label: topic === "__unassigned__" ? "" : topic, articles: values }));
}

export function readingLearningCue(article = {}) {
  const englishScore = Number(article?.english_score || 0);
  const expressionCount = Array.isArray(article?.expressions) ? article.expressions.length : 0;
  const readingMinutes = Math.max(0, Number(article?.reading_minutes || 0));
  if (englishScore >= 8.5 && expressionCount >= 3) return "richPhrasing";
  if (englishScore >= 8) return "strongLearning";
  if (readingMinutes > 0 && readingMinutes <= 4) return "focusedRead";
  return "goodPractice";
}

export function readingTopPicks(articles = [], limit = 3) {
  return (Array.isArray(articles) ? articles : [])
    .filter((article) => Number(article?.recommended_rank || 0) > 0)
    .sort((left, right) => Number(left.recommended_rank) - Number(right.recommended_rank))
    .slice(0, Math.max(0, Number(limit) || 0));
}

export function readingRecommendedPicks(articles = [], limit = 3) {
  const items = Array.isArray(articles) ? articles : [];
  const max = Math.max(0, Number(limit) || 0);
  if (!max) return [];
  const ranked = readingTopPicks(items, max);
  const rankedIDs = new Set(ranked.map((article) => String(article?.id || "")));
  return [...ranked, ...items.filter((article) => !rankedIDs.has(String(article?.id || "")))].slice(0, max);
}

export function articleExpressionSelection(expressions = [], selected = new Set()) {
  return (Array.isArray(expressions) ? expressions : []).filter((expression) => selected.has(String(expression?.id || "")));
}

function validServerTopics(values) {
  if (!Array.isArray(values)) return [];
  return values.filter((topic) => String(topic?.id || "").trim() && visibleTopicLabel(topic?.label));
}

function articleTopicIDs(article) {
  const out = [];
  const seen = new Set();
  for (const raw of Array.isArray(article?.topic_ids) ? article.topic_ids : []) {
    const value = String(raw || "").trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    out.push(value);
  }
  return out;
}

function articleTopics(article) {
  const values = Array.isArray(article?.topics) && article.topics.length ? article.topics : [article?.topic];
  const out = [];
  const seen = new Set();
  for (const raw of values) {
    const value = visibleTopicLabel(raw);
    if (!value) continue;
    const key = value.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}

function visibleTopicLabel(value) {
  const label = String(value || "").trim();
  return !label || label.toLocaleLowerCase() === "latest" ? "" : label;
}

function uniqueStrings(values) {
  const out = [];
  const seen = new Set();
  for (const raw of Array.isArray(values) ? values : []) {
    const value = String(raw || "").trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    out.push(value);
  }
  return out;
}

function boundedCount(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : Math.max(0, Number(fallback) || 0);
}

function countTopicExpressions(articleIds, articleById) {
  const expressions = new Set();
  for (const id of articleIds) {
    const article = articleById.get(id);
    for (const expression of Array.isArray(article?.expressions) ? article.expressions : []) {
      const text = String(expression?.text || "").replace(/\s+/g, " ").trim().toLocaleLowerCase();
      if (text) expressions.add(text);
    }
  }
  return expressions.size;
}

export function readingSavedExpressionIDs(article = {}) {
  return (Array.isArray(article?.expressions) ? article.expressions : [])
    .filter((expression) => expression?.saved === true)
    .map((expression) => String(expression?.id || "").trim())
    .filter(Boolean);
}
