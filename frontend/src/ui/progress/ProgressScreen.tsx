import { useQuery } from "@tanstack/react-query";
import { messageKeyFor } from "../../core/api/errors";
import { getProgressOverview } from "../../core/api/vade";
import { progressModel, type ProgressModel } from "../../core/progress/progress";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { Icon } from "../components/Icon";
import { useI18n } from "../i18n";
import { usePlatform } from "../PlatformContext";
import { SessionStatus } from "../screens/SessionStatus";
import { Focus } from "./parts/Focus";
import { shortDay } from "./parts/shortDay";
import { Workload } from "./parts/Workload";
import styles from "./Progress.module.css";

/** `/progress`: server-provided retention, study schedule and vocabulary health. Ported from app-secondary-views.js. */
export function ProgressScreen() {
  const { t } = useI18n();
  const { api } = usePlatform();
  const overview = useQuery({ queryKey: ["progress", "overview"], queryFn: () => getProgressOverview(api) });

  if (overview.isError) {
    return (
      <EmptyState
        role="alert"
        title={t(messageKeyFor(overview.error))}
        actions={
          <Button variant="primary" onClick={() => void overview.refetch()}>
            {t("common.tryAgain")}
          </Button>
        }
      />
    );
  }
  if (!overview.data) return <SessionStatus message={t("common.loading")} />;
  return <ProgressView model={progressModel(overview.data)} />;
}

function ProgressView({ model }: { model: ProgressModel }) {
  const i18n = useI18n();
  const { t, plural, formatNumber } = i18n;
  const next = model.nextScheduledIndex >= 0 ? model.workload[model.nextScheduledIndex] : undefined;
  let nextWorkCopy = t("progress.upcoming.none");
  if (next) {
    const day = model.nextScheduledIndex === 0 ? t("progress.upcoming.today") : shortDay(i18n, next.date);
    nextWorkCopy =
      next.count > 0 && next.plannedNew > 0
        ? plural("progress.upcoming.nextMixed", next.count, { new: next.plannedNew, day })
        : next.count > 0
          ? plural("progress.upcoming.next", next.count, { day })
          : plural("progress.upcoming.nextNew", next.plannedNew, { day });
  }
  const retentionCopy =
    model.totalReviews30 > 0
      ? t("progress.retentionSample", { remembered: model.rememberedReviews30, total: model.totalReviews30 })
      : t("progress.retentionNoSample");
  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <span className="eyebrow">{t("progress.eyebrow")}</span>
        <h1>{t("progress.title")}</h1>
        <p className="muted">{t("progress.description")}</p>
      </header>
      <Focus model={model} nextWorkCopy={nextWorkCopy} />
      <div className={styles.stats} role="list" aria-label={t("progress.summaryA11y")}>
        <Stat
          value={model.hasRetention ? `${model.retentionPercent}%` : "—"}
          label={t("progress.remembered")}
          copy={retentionCopy}
        />
        <Stat
          value={formatNumber(model.streakDays)}
          label={t("progress.dayStreak")}
          copy={t("progress.dayStreakCopy")}
        />
        <Stat
          value={formatNumber(model.reviewsToday)}
          label={t("progress.reviewsToday")}
          copy={t("progress.reviewsTodayCopy")}
        />
      </div>
      <Workload model={model} nextWorkCopy={nextWorkCopy} />
      <section className={`${styles.card} ${styles.section}`} aria-labelledby="progress-health-title">
        <div className={styles.sectionHead}>
          <div>
            <span className="eyebrow">{t("progress.healthEyebrow")}</span>
            <h2 id="progress-health-title">{t("progress.healthTitle")}</h2>
            <p className={`muted ${styles.sectionCopy}`}>{t("progress.healthCopy")}</p>
          </div>
        </div>
        <div className={styles.health} role="list">
          <Health
            value={formatNumber(model.activeWords)}
            label={t("progress.active")}
            copy={t("progress.activeCopy")}
          />
          <Health
            value={formatNumber(model.matureWords)}
            label={t("progress.mature")}
            copy={t("progress.matureCopy")}
          />
          <Health
            value={formatNumber(model.difficultWords)}
            label={t("progress.difficult")}
            copy={t("progress.difficultCopy")}
          />
          <Health value={formatNumber(model.new7d)} label={t("progress.new7d")} copy={t("progress.new7dCopy")} />
        </div>
      </section>
      <details className={`${styles.card} ${styles.explainer}`}>
        <summary>
          <span>{t("progress.explainerTitle")}</span>
          <Icon name="chevron-down" />
        </summary>
        <div className={styles.explainerBody}>
          <p className="muted">{t("progress.explainerCopy")}</p>
          <p className={`muted ${styles.timezone}`}>{t("progress.timezoneDetail", { timezone: model.timezone })}</p>
        </div>
      </details>
    </div>
  );
}

function Stat({ value, label, copy }: { value: string; label: string; copy: string }) {
  return (
    <section className={styles.stat} role="listitem">
      <strong>{value}</strong>
      <span>{label}</span>
      <small>{copy}</small>
    </section>
  );
}

function Health({ value, label, copy }: { value: string; label: string; copy: string }) {
  return (
    <div className={styles.healthStat} role="listitem">
      <strong>{value}</strong>
      <span>{label}</span>
      <small>{copy}</small>
    </div>
  );
}
