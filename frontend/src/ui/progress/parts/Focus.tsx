import { Link } from "react-router";
import type { ProgressModel } from "../../../core/progress/progress";
import { Icon } from "../../components/Icon";
import { useI18n } from "../../i18n";
import styles from "../Progress.module.css";

/** "Next step" card: due reviews, today's new words, or an all-clear. */
export function Focus({ model, nextWorkCopy }: { model: ProgressModel; nextWorkCopy: string }) {
  const { t, plural } = useI18n();
  const due = model.dueNow > 0;
  const title = due
    ? plural("progress.focusDueTitle", model.dueNow)
    : model.plannedNewToday > 0
      ? plural("progress.focusNewTitle", model.plannedNewToday)
      : t("progress.focusClearTitle");
  const copy = due
    ? t("progress.focusDueCopy")
    : model.plannedNewToday > 0
      ? plural("progress.focusNewCopy", model.plannedNewToday)
      : model.nextScheduledIndex >= 0
        ? nextWorkCopy
        : t("progress.focusNoUpcoming");
  return (
    <section className={`${styles.focus} ${due ? styles.isDue : styles.isClear}`}>
      <div className={styles.focusIcon}>
        <Icon name={due ? "review" : "check"} />
      </div>
      <div className={styles.focusCopy}>
        <span className="eyebrow">{t("progress.focusEyebrow")}</span>
        <h2>{title}</h2>
        <p>{copy}</p>
      </div>
      <Link className={styles.focusAction} to={due ? "/review" : "/home"}>
        {due ? t("progress.reviewNow") : t("progress.todayPlan")}
      </Link>
    </section>
  );
}
