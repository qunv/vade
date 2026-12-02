import type { ReadingArticle } from "../../../core/reading/reading-ui";
import { readingLearningCue } from "../../../core/reading/reading-ui";
import { Icon } from "../../components/Icon";
import { useI18n } from "../../i18n";
import styles from "../Reading.module.css";
import { articleID, hasCapability, readingTopicLabel, type ArticleState } from "./progress";

/** What every article presentation needs from the screen. */
export interface ArticleActions {
  stateOf(id: string): ArticleState;
  savedCount(article: ReadingArticle): number;
  queuedCount(article: ReadingArticle): number;
  onOpened(id: string): void;
  onMarkRead(id: string): void;
  onOpenExpressions(article: ReadingArticle, trigger: HTMLElement): void;
}

const stateClass = (state: ArticleState) => (state === "read" ? styles.isRead : "");

function SourceMeta({ article, includeTopic }: { article: ReadingArticle; includeTopic: boolean }) {
  const { formatDate } = useI18n();
  const publisher = String(article.publisher ?? "").trim();
  const published = article.published_at ? new Date(article.published_at) : null;
  const topic = readingTopicLabel(article.topic);
  return (
    <>
      {includeTopic && topic ? <span className={styles.topicPill}>{topic}</span> : null}
      {publisher ? <span>{publisher}</span> : null}
      {published && !Number.isNaN(published.getTime()) ? (
        <time dateTime={published.toISOString()}>{formatDate(published, { month: "short", day: "numeric" })}</time>
      ) : null}
    </>
  );
}

function Metrics({ article }: { article: ReadingArticle }) {
  const { t } = useI18n();
  if (!hasCapability(article, "local-learning-analysis")) return null;
  const cue = t(`reading.learningCue.${readingLearningCue(article)}`);
  return (
    <div className={styles.metrics} aria-label={cue}>
      <span className={`${styles.metric} ${styles.primaryMetric}`}>{cue}</span>
      <span className={styles.metricText}>
        {article.difficulty || "B2"} · {t("reading.readingTime", { minutes: article.reading_minutes || 0 })}
      </span>
    </div>
  );
}

function Status({ state, onMarkRead }: { state: ArticleState; onMarkRead: () => void }) {
  const { t } = useI18n();
  return (
    <div className={styles.status}>
      {state === "read" ? (
        <span className={styles.state}>
          <Icon name="check" size="sm" />
          {t("reading.read")}
        </span>
      ) : null}
      {state === "opened" ? (
        <>
          <span className={`${styles.state} ${styles.opened}`}>{t("reading.opened")}</span>
          <button type="button" className={styles.markRead} onClick={onMarkRead}>
            {t("reading.markRead")}
          </button>
        </>
      ) : null}
    </div>
  );
}

function ExpressionLauncher({
  article,
  variant,
  actions,
}: {
  article: ReadingArticle;
  variant: "feature" | "compact" | "inline";
  actions: ArticleActions;
}) {
  const { t, plural } = useI18n();
  const expressions = article.expressions ?? [];
  if (!expressions.length) return null;
  const savedCount = actions.savedCount(article);
  const queuedCount = actions.queuedCount(article);
  return (
    <button
      type="button"
      className={`${styles.launcher} ${styles[variant]}`}
      aria-haspopup="dialog"
      onClick={(event) => actions.onOpenExpressions(article, event.currentTarget)}
    >
      <span>
        {variant === "feature"
          ? t("reading.viewAndSaveExpressions")
          : plural("reading.expressionsToNotice", expressions.length)}
      </span>
      {savedCount ? (
        <span className={styles.savedInline}>{t("reading.savedInLibraryCount", { count: savedCount })}</span>
      ) : null}
      {queuedCount ? (
        <span className={styles.queuedInline}>{t("reading.queuedCount", { count: queuedCount })}</span>
      ) : null}
      <Icon name="chevron-right" size="sm" />
    </button>
  );
}

function ArticleLink({ article, actions }: { article: ReadingArticle; actions: ArticleActions }) {
  return (
    <a
      href={article.url || "#"}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => actions.onOpened(articleID(article))}
    >
      {article.title ?? ""}
      <Icon name="external" size="sm" />
    </a>
  );
}

export function FeatureCard({
  article,
  pickLabel,
  actions,
}: {
  article: ReadingArticle;
  pickLabel: string;
  actions: ArticleActions;
}) {
  const { t, plural } = useI18n();
  const id = articleID(article);
  const expressions = article.expressions ?? [];
  return (
    <article className={`${styles.card} ${styles.featureCard}`}>
      <div className={styles.cardTop}>
        <div className={styles.cardMeta}>
          <SourceMeta article={article} includeTopic />
        </div>
        <span className={styles.rank}>{pickLabel}</span>
      </div>
      <h3>{article.title ?? ""}</h3>
      {article.summary ? <p className={styles.summary}>{article.summary}</p> : null}
      <div className={styles.featureActions}>
        <a
          className={styles.primaryLink}
          href={article.url || "#"}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => actions.onOpened(id)}
        >
          <Icon name="external" size="sm" />
          <span>{t("reading.readArticle")}</span>
        </a>
        <Status state={actions.stateOf(id)} onMarkRead={() => actions.onMarkRead(id)} />
      </div>
      <Metrics article={article} />
      {expressions.length ? (
        <div className={styles.notice}>
          <span className={styles.noticeLabel}>{t("reading.noticeWhileReading")}</span>
          <ExpressionLauncher article={article} variant="feature" actions={actions} />
          <div
            className={styles.expressionPreview}
            aria-label={plural("reading.expressionsToNotice", expressions.length, { count: expressions.length })}
          >
            {expressions.slice(0, 3).map((expression, index) => (
              <span key={expression.id ?? index}>{expression.text ?? ""}</span>
            ))}
          </div>
          <small>{t("reading.noticeCopy")}</small>
        </div>
      ) : null}
    </article>
  );
}

export function SecondaryCard({ article, actions }: { article: ReadingArticle; actions: ArticleActions }) {
  const id = articleID(article);
  const state = actions.stateOf(id);
  return (
    <article className={`${styles.card} ${styles.secondaryCard} ${stateClass(state)}`}>
      <div className={styles.cardMeta}>
        <SourceMeta article={article} includeTopic />
      </div>
      <h3>
        <ArticleLink article={article} actions={actions} />
      </h3>
      {article.summary ? <p className={styles.summary}>{article.summary}</p> : null}
      <div className={styles.secondaryMeta}>
        <Metrics article={article} />
        <Status state={state} onMarkRead={() => actions.onMarkRead(id)} />
      </div>
      <ExpressionLauncher article={article} variant="compact" actions={actions} />
    </article>
  );
}

export function ArticleRow({ article, actions }: { article: ReadingArticle; actions: ArticleActions }) {
  const id = articleID(article);
  const state = actions.stateOf(id);
  return (
    <article className={`${styles.row} ${stateClass(state)}`}>
      <div className={styles.rowMain}>
        <div className={styles.rowMeta}>
          <div className={styles.cardMeta}>
            <SourceMeta article={article} includeTopic={false} />
          </div>
          <div className={styles.rowMetaActions}>
            <Metrics article={article} />
            <ExpressionLauncher article={article} variant="inline" actions={actions} />
            <Status state={state} onMarkRead={() => actions.onMarkRead(id)} />
          </div>
        </div>
        <div className={styles.rowCopy}>
          <h3>
            <ArticleLink article={article} actions={actions} />
          </h3>
          {article.summary ? <p className={styles.summary}>{article.summary}</p> : null}
        </div>
      </div>
    </article>
  );
}
