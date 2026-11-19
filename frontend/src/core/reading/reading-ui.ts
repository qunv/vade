export interface ReadingExpression {
  readonly id?: string;
  readonly text?: string;
  readonly kind?: string;
  readonly saved?: boolean;
  readonly cefr_level?: string;
  readonly dynamic?: boolean;
  readonly meaning?: string;
  readonly meaning_language?: string;
}

export interface ReadingArticle {
  readonly id?: string;
  readonly title?: string;
  readonly url?: string | null;
  readonly summary?: string;
  readonly source?: string;
  readonly source_name?: string;
  readonly topic?: string;
  readonly topics?: readonly string[];
  readonly topic_ids?: readonly string[];
  readonly recommended_rank?: number;
  readonly english_score?: number;
  readonly reading_minutes?: number;
  readonly expressions?: readonly ReadingExpression[];
  readonly source_id?: string;
  readonly source_article_id?: string;
  readonly event_id?: string;
  readonly topic_label?: string;
  readonly publisher?: string;
  readonly news_score?: number;
  readonly published_at?: string;
  readonly difficulty?: string;
  /** Rights-gated features (e.g. "local-learning-analysis"); absent means all allowed. */
  readonly capabilities?: readonly string[];
}

export interface ReadingServerTopic {
  readonly id?: string;
  readonly label?: string;
  readonly article_ids?: readonly string[];
  readonly event_ids?: readonly string[];
  readonly source_ids?: readonly string[];
  readonly article_count?: number;
  readonly event_count?: number;
  readonly source_count?: number;
  readonly expression_count?: number;
  readonly rank?: number;
}

export interface ReadingTopicSummary {
  readonly key: string;
  readonly topicId?: string;
  readonly topic: string;
  readonly articleCount: number;
  readonly eventCount: number;
  readonly sourceCount: number;
  readonly expressionCount: number;
  readonly leadTitle: string;
  readonly firstIndex: number;
  readonly rank?: number;
}

export interface ReadingArticleGroup<T extends ReadingArticle = ReadingArticle> {
  readonly topic: string;
  readonly label: string;
  readonly articles: T[];
}

export type ReadingLearningCue = "richPhrasing" | "strongLearning" | "focusedRead" | "goodPractice";

/** Server data is untrusted at runtime, so list inputs are re-checked even though they are typed as arrays. */
function asList<T>(value: readonly T[] | null | undefined): readonly T[] {
  return Array.isArray(value) ? value : [];
}

function normalizedExpressionText(expression: ReadingExpression | null | undefined): string {
  return String(expression?.text || "")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase();
}

export function readingTopicSummaries(
  articles: readonly ReadingArticle[] = [],
  serverTopics: readonly ReadingServerTopic[] = [],
): ReadingTopicSummary[] {
  const items = asList(articles);
  const topics = validServerTopics(serverTopics);
  if (topics.length) {
    const articleById = new Map(items.map((article) => [String(article?.id || ""), article]));
    return topics
      .map((topic, index) => {
        const articleIds = uniqueStrings(topic?.article_ids);
        const firstArticle = articleIds.map((id) => articleById.get(id)).find((article) => Boolean(article));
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
          rank: boundedCount(topic.rank, index + 1),
        };
      })
      .filter((summary) => summary.topic)
      .sort(
        (left, right) =>
          left.rank - right.rank ||
          right.eventCount - left.eventCount ||
          left.topic.localeCompare(right.topic) ||
          left.key.localeCompare(right.key),
      );
  }

  interface MutableSummary {
    key: string;
    topic: string;
    articleCount: number;
    eventCount: number;
    sourceCount: number;
    expressionCount: number;
    leadTitle: string;
    firstIndex: number;
    expressions: Set<string>;
  }
  const summaries = new Map<string, MutableSummary>();
  for (let index = 0; index < items.length; index += 1) {
    const article = items[index];
    for (const topic of articleTopics(article)) {
      let summary = summaries.get(topic);
      if (!summary) {
        summary = {
          key: topic,
          topic,
          articleCount: 0,
          eventCount: 0,
          sourceCount: 0,
          expressionCount: 0,
          leadTitle: String(article?.title || ""),
          firstIndex: index,
          expressions: new Set(),
        };
        summaries.set(topic, summary);
      }
      summary.articleCount += 1;
      for (const expression of asList(article?.expressions)) {
        const text = normalizedExpressionText(expression);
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
      firstIndex: summary.firstIndex,
    }))
    .sort(
      (left, right) =>
        right.articleCount - left.articleCount ||
        left.firstIndex - right.firstIndex ||
        left.topic.localeCompare(right.topic),
    );
}

export function readingTopics(
  articles: readonly ReadingArticle[] = [],
  serverTopics: readonly ReadingServerTopic[] = [],
): string[] {
  return readingTopicSummaries(articles, serverTopics).map((summary) => summary.key);
}

function pushGroup<T>(groups: Map<string, T[]>, key: string, article: T): void {
  const bucket = groups.get(key);
  if (bucket) bucket.push(article);
  else groups.set(key, [article]);
}

export function groupedReadingArticles<T extends ReadingArticle>(
  articles: readonly T[] = [],
  selectedTopic = "all",
  serverTopics: readonly ReadingServerTopic[] = [],
): ReadingArticleGroup<T>[] {
  const items = asList(articles);
  const topics = validServerTopics(serverTopics);
  if (topics.length) {
    const summaries = readingTopicSummaries(items, topics);
    const labelById = new Map(summaries.map((summary) => [summary.key, summary.topic]));
    const order = new Map(summaries.map((summary, index) => [summary.key, index]));
    const filtered =
      selectedTopic === "all" ? items : items.filter((article) => articleTopicIDs(article).includes(selectedTopic));
    const groups = new Map<string, T[]>();
    for (const article of filtered) {
      const key = selectedTopic === "all" ? articleTopicIDs(article)[0] || "unassigned" : selectedTopic;
      pushGroup(groups, key, article);
    }
    return [...groups.entries()]
      .sort(
        ([left], [right]) =>
          (order.get(left) ?? Number.MAX_SAFE_INTEGER) - (order.get(right) ?? Number.MAX_SAFE_INTEGER) ||
          left.localeCompare(right),
      )
      .map(([topic, values]) => ({ topic, label: labelById.get(topic) || "", articles: values }));
  }

  const filtered =
    selectedTopic === "all" ? items : items.filter((article) => articleTopics(article).includes(selectedTopic));
  const groups = new Map<string, T[]>();
  for (const article of filtered) {
    const topic = selectedTopic === "all" ? articleTopics(article)[0] || "__unassigned__" : selectedTopic;
    pushGroup(groups, topic, article);
  }
  const topicOrder = new Map(readingTopics(filtered).map((topic, index) => [topic, index]));
  return [...groups.entries()]
    .sort(
      ([left], [right]) =>
        (topicOrder.get(left) ?? Number.MAX_SAFE_INTEGER) - (topicOrder.get(right) ?? Number.MAX_SAFE_INTEGER),
    )
    .map(([topic, values]) => ({ topic, label: topic === "__unassigned__" ? "" : topic, articles: values }));
}

export function readingLearningCue(article: ReadingArticle = {}): ReadingLearningCue {
  const englishScore = Number(article?.english_score || 0);
  const expressionCount = Array.isArray(article?.expressions) ? article.expressions.length : 0;
  const readingMinutes = Math.max(0, Number(article?.reading_minutes || 0));
  if (englishScore >= 8.5 && expressionCount >= 3) return "richPhrasing";
  if (englishScore >= 8) return "strongLearning";
  if (readingMinutes > 0 && readingMinutes <= 4) return "focusedRead";
  return "goodPractice";
}

export function readingTopPicks<T extends ReadingArticle>(articles: readonly T[] = [], limit = 3): T[] {
  return asList(articles)
    .filter((article) => Number(article?.recommended_rank || 0) > 0)
    .sort((left, right) => Number(left.recommended_rank) - Number(right.recommended_rank))
    .slice(0, Math.max(0, Number(limit) || 0));
}

export function readingRecommendedPicks<T extends ReadingArticle>(articles: readonly T[] = [], limit = 3): T[] {
  const items = asList(articles);
  const max = Math.max(0, Number(limit) || 0);
  if (!max) return [];
  const ranked = readingTopPicks(items, max);
  const rankedIDs = new Set(ranked.map((article) => String(article?.id || "")));
  return [...ranked, ...items.filter((article) => !rankedIDs.has(String(article?.id || "")))].slice(0, max);
}

export function articleExpressionSelection<T extends ReadingExpression>(
  expressions: readonly T[] = [],
  selected: ReadonlySet<string> = new Set(),
): T[] {
  return asList(expressions).filter((expression) => selected.has(String(expression?.id || "")));
}

function validServerTopics(values: readonly ReadingServerTopic[] | null | undefined): readonly ReadingServerTopic[] {
  if (!Array.isArray(values)) return [];
  return values.filter((topic) => String(topic?.id || "").trim() && visibleTopicLabel(topic?.label));
}

function articleTopicIDs(article: ReadingArticle | null | undefined): string[] {
  return uniqueStrings(article?.topic_ids);
}

function articleTopics(article: ReadingArticle | null | undefined): string[] {
  const values = Array.isArray(article?.topics) && article.topics.length ? article.topics : [article?.topic];
  const out: string[] = [];
  const seen = new Set<string>();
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

function visibleTopicLabel(value: unknown): string {
  const label = String(value || "").trim();
  return !label || label.toLocaleLowerCase() === "latest" ? "" : label;
}

function uniqueStrings(values: readonly unknown[] | null | undefined): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(values) ? values : []) {
    const value = String(raw || "").trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    out.push(value);
  }
  return out;
}

function boundedCount(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : Math.max(0, Number(fallback) || 0);
}

function countTopicExpressions(
  articleIds: readonly string[],
  articleById: ReadonlyMap<string, ReadingArticle>,
): number {
  const expressions = new Set<string>();
  for (const id of articleIds) {
    const article = articleById.get(id);
    for (const expression of asList(article?.expressions)) {
      const text = normalizedExpressionText(expression);
      if (text) expressions.add(text);
    }
  }
  return expressions.size;
}

export function readingSavedExpressionIDs(article: ReadingArticle = {}): string[] {
  return asList(article?.expressions)
    .filter((expression) => expression?.saved === true)
    .map((expression) => String(expression?.id || "").trim())
    .filter(Boolean);
}
