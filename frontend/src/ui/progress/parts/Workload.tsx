import { workloadDayModel, type ProgressModel, type WorkloadDay } from "../../../core/progress/progress";
import { Icon } from "../../components/Icon";
import { useI18n } from "../../i18n";
import styles from "../Progress.module.css";
import { shortDay } from "./shortDay";

/** Seven-day study schedule with the Today progress marker. */
export function Workload({ model, nextWorkCopy }: { model: ProgressModel; nextWorkCopy: string }) {
  const i18n = useI18n();
  const { t, plural } = i18n;
  const { workload } = model;
  const dayName = (day: WorkloadDay, index: number) =>
    index === 0 ? t("progress.upcoming.today") : shortDay(i18n, day.date);
  const days = workload
    .map((day, index) =>
      t("progress.upcoming.dayA11y", { day: dayName(day, index), reviews: day.count, new: day.plannedNew }),
    )
    .join("; ");
  const chartLabel = workload.length ? t("progress.upcoming.a11y", { days }) : t("progress.upcoming.noneA11y");
  const sectionCopy =
    [
      model.scheduledReviews7d ? plural("progress.upcoming.weekTotal", model.scheduledReviews7d) : "",
      model.plannedNew7d ? plural("progress.upcoming.plannedNewWeek", model.plannedNew7d) : "",
    ]
      .filter(Boolean)
      .join(" · ") || t("progress.upcoming.emptyCopy");
  const beyondCopy = model.beyondPlan
    ? plural(
        model.newDailyLimit > 0 ? "progress.upcoming.beyondPlan" : "progress.upcoming.noNewCapacity",
        model.beyondPlan,
      )
    : "";
  return (
    <section className={`${styles.card} ${styles.section}`} aria-labelledby="progress-workload-title">
      <div className={styles.sectionHead}>
        <div>
          <span className="eyebrow">{t("progress.upcoming.eyebrow")}</span>
          <h2 id="progress-workload-title">{t("progress.upcoming.title")}</h2>
          <p className={`muted ${styles.sectionCopy}`}>{sectionCopy}</p>
        </div>
        <span className={styles.workloadSummary}>{nextWorkCopy}</span>
      </div>
      {workload.length ? (
        <div className={styles.chart} role="list" aria-label={chartLabel}>
          {workload.map((day, index) => (
            <WorkloadDayCell key={`${day.date}-${index}`} day={day} index={index} model={model} />
          ))}
        </div>
      ) : (
        <div className={styles.empty}>
          <strong>{t("progress.upcoming.emptyTitle")}</strong>
          <span>{t("progress.upcoming.emptyCopy")}</span>
        </div>
      )}
      {beyondCopy ? (
        <div className={styles.note}>
          <Icon name="info" size="sm" />
          <span>{beyondCopy}</span>
        </div>
      ) : null}
    </section>
  );
}

function WorkloadDayCell({ day, index, model }: { day: WorkloadDay; index: number; model: ProgressModel }) {
  const i18n = useI18n();
  const { t } = i18n;
  const m = workloadDayModel(day, index, model.chartMax, model.todayPlan);
  const weekday = shortDay(i18n, day.date);
  const spoken = m.isToday ? t("progress.upcoming.today") : weekday;
  const label = m.hasProgress
    ? t("progress.upcoming.todayProgressA11y", {
        day: spoken,
        completed: m.todayCompleted,
        total: m.todayTotal,
        reviews: m.reviews,
        new: m.plannedNew,
      })
    : t("progress.upcoming.dayA11y", { day: spoken, reviews: m.reviews, new: m.plannedNew });
  const classes = [
    styles.day,
    m.isToday ? styles.isToday : "",
    m.hasProgress ? styles.hasProgress : "",
    m.isComplete ? styles.isComplete : "",
  ]
    .filter(Boolean)
    .join(" ");
  const primary = m.isComplete
    ? t("progress.upcoming.done")
    : m.hasProgress
      ? `${m.todayCompleted}/${m.todayTotal}`
      : String(m.remaining);
  const mix = m.isComplete
    ? t("progress.upcoming.doneToday")
    : `${m.reviews} ${t("progress.upcoming.reviewShort")} · ${m.plannedNew} ${t("progress.upcoming.newShort")}`;
  return (
    <div className={classes} role="listitem" aria-label={label}>
      <div className={styles.barWrap} aria-hidden="true">
        <span
          className={`${styles.bar}${m.displayTotal === 0 ? ` ${styles.barEmpty}` : ""}`}
          style={{ height: `${m.barHeight}%` }}
        >
          {m.hasProgress ? <span className={styles.barDone} style={{ height: `${m.progressPercent}%` }} /> : null}
        </span>
      </div>
      <strong>{primary}</strong>
      <span className={styles.dayMix}>{mix}</span>
      <small>{weekday}</small>
      <span className={styles.todayMark}>{m.isToday ? t("progress.upcoming.today") : ""}</span>
    </div>
  );
}
