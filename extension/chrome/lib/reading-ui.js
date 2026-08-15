export const READING_TOPIC_ORDER = Object.freeze(["Technology", "Markets", "Economy", "Business", "World", "Work & Life"]);

export function readingTopics(articles = []) {
  const available = new Set((Array.isArray(articles) ? articles : []).map((article) => String(article?.topic || "")).filter(Boolean));
  return READING_TOPIC_ORDER.filter((topic) => available.has(topic));
}

export function groupedReadingArticles(articles = [], selectedTopic = "all") {
  const items = Array.isArray(articles) ? articles : [];
  const filtered = selectedTopic === "all" ? items : items.filter((article) => article?.topic === selectedTopic);
  const groups = new Map();
  for (const article of filtered) {
    const topic = String(article?.topic || "Business");
    if (!groups.has(topic)) groups.set(topic, []);
    groups.get(topic).push(article);
  }
  return [...groups.entries()]
    .sort(([left], [right]) => topicIndex(left) - topicIndex(right))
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

function topicIndex(topic) {
  const index = READING_TOPIC_ORDER.indexOf(topic);
  return index === -1 ? READING_TOPIC_ORDER.length : index;
}
