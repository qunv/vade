import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { messageKeyFor } from "../../core/api/errors";
import { getTodaysReading, type ReadingDigest } from "../../core/api/vade";
import {
  groupedReadingArticles,
  readingRecommendedPicks,
  readingTopics,
  readingTopicSummaries,
  type ReadingArticle,
} from "../../core/reading/reading-ui";
import { readingCaptureKey } from "../../core/capture/capture-service";
import { useAuthState } from "../auth";
import { refreshReadingCaptureState, useCaptureService } from "../capture/useCaptureService";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { Icon } from "../components/Icon";
import { useI18n } from "../i18n";
import { usePlatform } from "../PlatformContext";
import { ArticleRow, FeatureCard, SecondaryCard, type ArticleActions } from "./parts/ArticleCards";
import { ExpressionDrawer } from "./parts/ExpressionDrawer";
import {
  articleID,
  articleState,
  loadProgress,
  readingTopicLabel,
  saveProgress,
  savedExpressionIDs,
  type ReadingProgress,
} from "./parts/progress";
import { ReadingPrep } from "./parts/ReadingPrep";
import styles from "./Reading.module.css";

/** Today's Reading (`/reading`): a small, ranked set of stories; words are saved only on request. */
export function ReadingScreen() {
  const { t } = useI18n();
  const { api } = usePlatform();
  const auth = useAuthState();
  const userId = auth.status === "signedIn" ? auth.user.id : null;
  // Shares its key with Today's coach: the digest is slow to build, so reuse it.
  const reading = useQuery({
    queryKey: ["reading-today"],
    queryFn: () => getTodaysReading(api),
    retry: false,
    staleTime: 5 * 60_000,
  });

  if (!reading.data && reading.isError && !reading.isFetching) {
    return (
      <EmptyState
        role="alert"
        title={t(messageKeyFor(reading.error))}
        actions={
          <Button variant="primary" onClick={() => void reading.refetch()}>
            {t("common.tryAgain")}
          </Button>
        }
      />
    );
  }
  if (!reading.data) return <ReadingPrep />;
  // Opened/read/saved state belongs to one digest date.
  return <ReadingDigestView key={`${userId}:${reading.data.date ?? ""}`} digest={reading.data} userId={userId} />;
}

function ReadingDigestView({ digest, userId }: { digest: ReadingDigest; userId: string | null }) {
  const i18n = useI18n();
  const { t, plural, formatNumber, formatDate } = i18n;
  const [searchParams, setSearchParams] = useSearchParams();
  const [progress, setProgress] = useState<ReadingProgress>(() => loadProgress(digest.date, userId));
  const [drawerArticleId, setDrawerArticleId] = useState<string | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const capture = useCaptureService();
  const queryClient = useQueryClient();
  const outbox = useQuery({
    queryKey: ["reading-capture-outbox", userId],
    queryFn: () => capture?.readingOutbox() ?? null,
    enabled: Boolean(capture),
    networkMode: "always",
  });
  const queued = new Set(outbox.data?.pending);
  const failed = new Set(outbox.data?.failed);
  const queuedCount = (article: ReadingArticle) =>
    captureIDs(article, queued, savedExpressionIDs(article, progress)).size;

  useEffect(() => saveProgress(digest.date, progress, userId), [digest.date, progress, userId]);

  const { articles, topics } = digest;
  const summaries = readingTopicSummaries(articles, topics);
  const requestedTopic = searchParams.get("topic") ?? "all";
  const selectedTopic =
    requestedTopic !== "all" && readingTopics(articles, topics).includes(requestedTopic) ? requestedTopic : "all";
  const selectedLabel = summaries.find((summary) => summary.key === selectedTopic)?.topic || selectedTopic;
  const scoped: ReadingArticle[] =
    selectedTopic === "all"
      ? articles
      : groupedReadingArticles(articles, selectedTopic, topics).flatMap((group) => group.articles);
  const picks = readingRecommendedPicks(scoped, 3);
  const primary = picks[0] ?? null;
  const secondary = picks.slice(1, 3);
  const pickIDs = new Set(picks.map(articleID));
  const groups = groupedReadingArticles(
    scoped.filter((article) => !pickIDs.has(articleID(article))),
    selectedTopic,
    topics,
  );

  const topicLabel = readingTopicLabel(selectedLabel);
  const all = selectedTopic === "all";
  const startHeading = all ? t("reading.bestPicks") : t("reading.bestInTopic", { topic: topicLabel });
  const secondaryHeading = all ? t("reading.twoMore") : t("reading.moreInTopic", { topic: topicLabel });
  const pickLabel = all ? t("reading.pickOfDay") : t("reading.topicPick");
  const storyCount = plural("reading.storyCount", articles.length, { count: articles.length });
  const headerMeta = primary
    ? t("reading.recommendedReadMeta", { time: t("reading.readingTime", { minutes: primary.reading_minutes || 0 }) })
    : storyCount;
  const dateMatch = /^\d{4}-\d{2}-\d{2}$/.test(digest.date ?? "");
  const dateLabel = dateMatch ? formatDate(new Date(`${digest.date}T12:00:00`), { dateStyle: "long" }) : "";

  function selectTopic(key: string) {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (key === "all") next.delete("topic");
        else next.set("topic", key);
        return next;
      },
      { replace: true },
    );
  }

  const actions: ArticleActions = {
    stateOf: (id) => articleState(progress, id),
    savedCount: (article) => savedExpressionIDs(article, progress).size,
    queuedCount,
    onOpened: (id) =>
      setProgress((current) =>
        current.opened.includes(id) ? current : { ...current, opened: [...current.opened, id] },
      ),
    onMarkRead: (id) =>
      setProgress((current) => ({
        ...current,
        opened: current.opened.includes(id) ? current.opened : [...current.opened, id],
        read: current.read.includes(id) ? current.read : [...current.read, id],
      })),
    onOpenExpressions: (article, trigger) => {
      triggerRef.current = trigger;
      setDrawerArticleId(articleID(article));
    },
  };

  const drawerArticle =
    drawerArticleId === null ? null : articles.find((article) => articleID(article) === drawerArticleId);

  const drawerSaved = drawerArticle ? savedExpressionIDs(drawerArticle, progress) : new Set<string>();
  const drawerQueued = drawerArticle ? captureIDs(drawerArticle, queued, drawerSaved) : new Set<string>();
  const drawerFailed = drawerArticle
    ? captureIDs(drawerArticle, failed, new Set([...drawerSaved, ...drawerQueued]))
    : new Set<string>();

  return (
    <>
      <header className={styles.head}>
        <h1>{t("reading.title")}</h1>
        <p className="muted">{t("reading.description")}</p>
        <div className={styles.headContext}>
          {dateLabel ? (
            <>
              <span>{dateLabel}</span>
              <span aria-hidden="true">·</span>
            </>
          ) : null}
          <span>{headerMeta}</span>
        </div>
      </header>
      <details className={styles.principle}>
        <summary>
          <Icon name="info" size="sm" />
          <strong>{t("reading.principleTitle")}</strong>
          <Icon name="chevron-down" size="sm" />
        </summary>
        <p>{t("reading.principleCopy")}</p>
      </details>
      {digest.recent_fallback ? (
        <div className={styles.recentFallback} role="status">
          {t("reading.recentFallback")}
        </div>
      ) : null}
      {digest.stale ? (
        <div className={styles.stale} role="status">
          {t("reading.stale")}
        </div>
      ) : null}
      {articles.length ? (
        <>
          {primary ? (
            <>
              <section className={`${styles.section} ${styles.start}`}>
                <div className={`${styles.startGrid} ${secondary.length ? "" : styles.single}`}>
                  <div className={styles.startPrimaryHead}>
                    <h2>{startHeading}</h2>
                  </div>
                  {secondary.length ? (
                    <div className={styles.secondaryHeading}>
                      <strong>{secondaryHeading}</strong>
                    </div>
                  ) : null}
                  <FeatureCard article={primary} pickLabel={pickLabel} actions={actions} />
                  {secondary.length ? (
                    <aside className={styles.secondaryPicks} aria-label={secondaryHeading}>
                      {secondary.map((article) => (
                        <SecondaryCard key={articleID(article)} article={article} actions={actions} />
                      ))}
                    </aside>
                  ) : null}
                </div>
              </section>
              {articleState(progress, articleID(primary)) === "read" ? (
                <section className={styles.stop} role="status">
                  <Icon name="check" size="sm" />
                  <div>
                    <strong>{t("reading.stopTitle")}</strong>
                    <span>{t("reading.stopCopy")}</span>
                  </div>
                </section>
              ) : null}
            </>
          ) : null}
          {summaries.length ? (
            <section className={styles.liveTopics} aria-labelledby="reading-live-topics-title">
              <div className={styles.liveTopicsHead}>
                <div>
                  <span className="eyebrow">{t("reading.liveTopics")}</span>
                  <h2 id="reading-live-topics-title">{t("reading.liveTopicsTitle")}</h2>
                </div>
                <p>{t("reading.liveTopicsCopy")}</p>
              </div>
              <div className={styles.topicGrid} role="group" aria-label={t("reading.filterA11y")}>
                <button
                  type="button"
                  className={`${styles.topicCard} ${all ? styles.active : ""}`}
                  aria-pressed={all}
                  onClick={() => selectTopic("all")}
                >
                  <span className={styles.topicName}>{t("reading.allTopics")}</span>
                  <span className={styles.topicStats}>{storyCount}</span>
                </button>
                {summaries.slice(0, 6).map((summary) => {
                  const active = summary.key === selectedTopic;
                  return (
                    <button
                      key={summary.key}
                      type="button"
                      className={`${styles.topicCard} ${active ? styles.active : ""}`}
                      aria-pressed={active}
                      onClick={() => selectTopic(summary.key)}
                    >
                      <span className={styles.topicName}>{readingTopicLabel(summary.topic)}</span>
                      <span className={styles.topicStats}>
                        {plural("reading.storyCount", summary.articleCount, { count: summary.articleCount })}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}
          {groups.length ? (
            <section className={styles.section}>
              <div className={styles.sectionHead}>
                <div>
                  <span className="eyebrow">{t("reading.moreStories")}</span>
                  <h2>{all ? t("reading.allTopics") : topicLabel}</h2>
                </div>
              </div>
              <div className={styles.groups}>
                {groups.map((group) => (
                  <section key={group.topic} className={styles.topicGroup}>
                    <div className={styles.topicHeading}>
                      <h3>{readingTopicLabel(group.label || group.topic) || t("reading.otherStories")}</h3>
                      <span>{formatNumber(group.articles.length)}</span>
                    </div>
                    <div className={`${styles.card} ${styles.list}`}>
                      {group.articles.map((article) => (
                        <ArticleRow key={articleID(article)} article={article} actions={actions} />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            </section>
          ) : null}
        </>
      ) : (
        <EmptyState icon="Aa" title={t("reading.emptyTitle")}>
          {t("reading.emptyCopy")}
        </EmptyState>
      )}
      <details className={styles.method}>
        <summary>
          <Icon name="info" size="sm" />
          <span>{t("reading.methodTitle")}</span>
        </summary>
        <div className={styles.methodBody}>
          <p>{t("reading.methodCopy")}</p>
        </div>
      </details>
      {drawerArticle ? (
        <ExpressionDrawer
          article={drawerArticle}
          savedIds={drawerSaved}
          queuedIds={drawerQueued}
          failedIds={drawerFailed}
          captureReady={Boolean(capture && outbox.isSuccess)}
          retryAvailable={outbox.isError}
          onAdd={async (expressions) => {
            if (!capture) throw new Error("Capture unavailable");
            let sent = 0;
            try {
              const result = await capture.captureReading(drawerArticle, expressions);
              sent = result.saved.length;
              if (sent) {
                const id = articleID(drawerArticle);
                setProgress((current) => ({
                  ...current,
                  saved: { ...current.saved, [id]: [...new Set([...(current.saved[id] ?? []), ...result.saved])] },
                }));
              }
              return result;
            } finally {
              await refreshReadingCaptureState(queryClient, sent);
            }
          }}
          onSync={async () => {
            if (!capture) return;
            let sent = 0;
            try {
              ({ sent } = await capture.flush());
            } finally {
              await refreshReadingCaptureState(queryClient, sent);
            }
          }}
          onClose={() => {
            setDrawerArticleId(null);
            triggerRef.current?.focus({ preventScroll: true });
          }}
        />
      ) : null}
    </>
  );
}

function captureIDs(article: ReadingArticle, keys: ReadonlySet<string>, excluded: ReadonlySet<string>) {
  const ids = new Set<string>();
  for (const expression of article.expressions ?? []) {
    const id = expression.id;
    if (id && !excluded.has(id) && keys.has(readingCaptureKey(expression.text))) ids.add(id);
  }
  return ids;
}
