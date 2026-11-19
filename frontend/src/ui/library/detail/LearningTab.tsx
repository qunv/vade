import { useState } from "react";
import { Link } from "react-router";
import type { LearningCard, VocabularyDetail } from "../../../core/api/library";
import {
  formatDueRelativeInline,
  formatReviewDate,
  formatReviewInterval,
  ratingLabel,
} from "../../../core/study/review";
import { useI18n } from "../../i18n";
import styles from "../Detail.module.css";
import { statusLabel } from "./labels";

const finite = (value: number | null | undefined): value is number => value != null && Number.isFinite(Number(value));

export function LearningTab({ detail }: { detail: VocabularyDetail }) {
  const i18n = useI18n();
  const { t } = i18n;
  // Stable "now" for due/not-due decisions; every schedule itself comes from the server.
  const [now] = useState(() => Date.now());
  const cards = detail.learning?.cards ?? [];
  return (
    <>
      <section className={styles.learningCard}>
        <div className={styles.sectionTitleRow}>
          <div>
            <span className="eyebrow">{t("word.tabLearning")}</span>
            <h2>{t("learning.whenBack")}</h2>
          </div>
          <Link className={styles.studyNow} to="/review">
            {t("study.now")}
          </Link>
        </div>
        <Overview cards={cards} now={now} />
        <CardRows detail={detail} now={now} />
        <details className={styles.explainer}>
          <summary>{t("learning.howScheduling")}</summary>
          <p>{t("learning.scheduleCopy")}</p>
        </details>
      </section>
      <details className={styles.historyCard}>
        <summary>
          <span>
            <span className="eyebrow">{t("learning.history")}</span>
            <strong>{t("learning.pastReviews")}</strong>
          </span>
          <span className="muted">{t("learning.optionalDetail")}</span>
        </summary>
        <History cards={cards} />
      </details>
    </>
  );
}

function Overview({ cards, now }: { cards: readonly LearningCard[]; now: number }) {
  const i18n = useI18n();
  const { t } = i18n;
  const introduced = cards.filter((card) => card.introduced_at);
  if (!introduced.length) {
    return (
      <div className={`${styles.overview} ${styles.overviewNew}`}>
        <strong>{t("learning.notStudied")}</strong>
        <span>{t("learning.notStudiedCopy")}</span>
      </div>
    );
  }
  const due = introduced.filter((card) => card.due_at && Date.parse(card.due_at) <= now);
  if (due.length) {
    return (
      <div className={`${styles.overview} ${styles.overviewDue}`}>
        <strong>{i18n.plural("learning.dueCards", due.length, { count: due.length })}</strong>
        <span>{t("learning.scheduledReady")}</span>
      </div>
    );
  }
  const next = introduced
    .filter((card) => card.due_at)
    .sort((a, b) => Date.parse(a.due_at ?? "") - Date.parse(b.due_at ?? ""))[0];
  if (!next) {
    return (
      <div className={styles.overview}>
        <strong>{t("learning.inProgress")}</strong>
        <span>{t("learning.nextAfterReview")}</span>
      </div>
    );
  }
  return (
    <div className={styles.overview}>
      <strong>{t("learning.nextReview", { relative: formatDueRelativeInline(i18n, next.due_at, now) })}</strong>
      <span>{formatReviewDate(i18n, next.due_at)}</span>
    </div>
  );
}

function CardRows({ detail, now }: { detail: VocabularyDetail; now: number }) {
  const i18n = useI18n();
  const { t } = i18n;
  const cards = detail.learning?.cards ?? [];
  const byType = new Map(cards.map((card) => [card.card_type, card]));
  const hasContext = detail.contexts.some((context) => context.context_sentence);
  const definitions = [
    ["RECALL_MEANING", t("learning.cardMeaning"), t("learning.cardMeaningCopy"), t("learning.cardAvailable")],
    ["RECALL_TERM", t("learning.cardProductive"), t("learning.cardProductiveCopy"), t("learning.cardProductiveLocked")],
    [
      "CLOZE",
      t("learning.cardCloze"),
      t("learning.cardClozeCopy"),
      hasContext ? t("learning.cardClozeLocked") : t("learning.cardNeedsContext"),
    ],
  ] as const;
  return (
    <div className={styles.cardList}>
      {definitions.map(([type, title, copy, lockedCopy]) => {
        const card = byType.get(type);
        const introduced = Boolean(card?.introduced_at);
        const badge = card
          ? introduced
            ? statusLabel(i18n, card.state || "LEARNING")
            : t("status.new")
          : t("status.locked");
        return (
          <article key={type} className={styles.cardRow}>
            <span className={styles.cardCopy}>
              <strong>{title}</strong>
              <small>{card ? copy : lockedCopy}</small>
            </span>
            <span className={`${styles.badge} ${introduced ? styles.badgeReady : styles.badgePending}`}>{badge}</span>
            {card?.introduced_at && card.due_at ? <Schedule card={card} dueAt={card.due_at} now={now} /> : null}
          </article>
        );
      })}
    </div>
  );
}

function Schedule({ card, dueAt, now }: { card: LearningCard; dueAt: string; now: number }) {
  const i18n = useI18n();
  const { t } = i18n;
  const interval = card.last_review_at
    ? formatReviewInterval(i18n, { due_at: dueAt }, Date.parse(card.last_review_at))
    : "";
  const metrics: [string, string][] = [];
  if (interval) metrics.push([t("learning.metricInterval"), interval]);
  if (finite(card.stability)) metrics.push([t("learning.metricStability"), `${Number(card.stability).toFixed(1)}d`]);
  if (finite(card.difficulty))
    metrics.push([t("learning.metricDifficulty"), `${Number(card.difficulty).toFixed(1)}/10`]);
  metrics.push([t("learning.metricReviews"), String(Number(card.repetitions || 0))]);
  if (Number(card.lapses || 0) > 0) metrics.push([t("learning.metricLapses"), String(card.lapses)]);
  return (
    <>
      <div className={styles.cardSchedule}>
        <strong>
          {Date.parse(dueAt) <= now
            ? t("home.dueNow")
            : t("learning.nextReview", { relative: formatDueRelativeInline(i18n, dueAt, now) })}
        </strong>
        <small>{formatReviewDate(i18n, dueAt)}</small>
      </div>
      <details className={styles.metricsDetails}>
        <summary>{t("learning.fsrsDetails")}</summary>
        <div className={styles.metrics}>
          {metrics.map(([label, value]) => (
            <span key={label} className={styles.metric}>
              <strong>{value}</strong>
              <small>{label}</small>
            </span>
          ))}
        </div>
      </details>
    </>
  );
}

function History({ cards }: { cards: readonly LearningCard[] }) {
  const i18n = useI18n();
  const { t } = i18n;
  const names: Record<string, string> = {
    RECALL_MEANING: t("learning.historyMeaning"),
    RECALL_TERM: t("learning.historyProductive"),
    CLOZE: t("learning.historyCloze"),
  };
  const events = cards
    .flatMap((card) => (card.history ?? []).map((event) => ({ ...event, card_type: card.card_type })))
    .sort((a, b) => (Date.parse(b.reviewed_at) || 0) - (Date.parse(a.reviewed_at) || 0))
    .slice(0, 10);
  if (!events.length) {
    return (
      <div className={styles.history}>
        <p className="muted">{t("learning.historyEmpty")}</p>
      </div>
    );
  }
  const ratingClass: Record<number, string | undefined> = {
    1: styles.rating1,
    2: styles.rating2,
    3: styles.rating3,
    4: styles.rating4,
  };
  return (
    <div className={styles.history}>
      {events.map((event, index) => {
        const interval =
          event.next_due_at && event.reviewed_at
            ? formatReviewInterval(i18n, { due_at: event.next_due_at }, Date.parse(event.reviewed_at))
            : "";
        return (
          <article key={`${event.reviewed_at}-${event.card_type}-${index}`} className={styles.historyRow}>
            <span className={`${styles.rating} ${ratingClass[Number(event.rating)] ?? ""}`}>
              {ratingLabel(i18n, event.rating).slice(0, 1)}
            </span>
            <span className={styles.historyCopy}>
              <strong>{`${ratingLabel(i18n, event.rating)} · ${names[event.card_type] ?? t("status.review")}`}</strong>
              <small>{formatReviewDate(i18n, event.reviewed_at)}</small>
            </span>
            <span className={styles.historyNext}>
              {interval ? t("learning.historyNext", { interval }) : statusLabel(i18n, event.next_state || "review")}
            </span>
          </article>
        );
      })}
    </div>
  );
}
