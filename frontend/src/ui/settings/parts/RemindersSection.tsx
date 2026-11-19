import { Card } from "../../components/Card";
import { Field } from "../../components/Field";
import { Icon } from "../../components/Icon";
import { useI18n } from "../../i18n";
import styles from "../Settings.module.css";
import type { FormSectionProps } from "./FormSectionProps";
import { ToggleRow } from "./ToggleRow";

/** Reminder preferences live on the server; only the Chrome extension delivers them. */
export function RemindersSection({ form, update }: FormSectionProps) {
  const { t } = useI18n();
  return (
    <Card
      id="settings-notifications"
      className={styles.section}
      tabIndex={-1}
      aria-labelledby="settings-reminders-title"
    >
      <div className={styles.sectionHead}>
        <span className="eyebrow">{t("settings.reminders")}</span>
        <h2 id="settings-reminders-title">{t("settings.reviewNotifications")}</h2>
        <p className={styles.note}>
          <Icon name="info" size="sm" />
          <span>{t("web.settings.remindersViaExtension")}</span>
        </p>
      </div>
      <ToggleRow
        label={t("settings.dueNotifications")}
        hint={t("settings.dueNotificationsCopy")}
        checked={form.reminderEnabled}
        onChange={(reminderEnabled) => update({ reminderEnabled })}
      />
      <div className={styles.quietHours}>
        <span>{t("settings.quietHours")}</span>
        <div className={styles.fields}>
          <Field
            label={t("settings.quietStart")}
            type="time"
            value={form.quietHoursStart}
            onChange={(event) => update({ quietHoursStart: event.currentTarget.value })}
          />
          <Field
            label={t("settings.quietEnd")}
            type="time"
            value={form.quietHoursEnd}
            onChange={(event) => update({ quietHoursEnd: event.currentTarget.value })}
          />
        </div>
      </div>
      <details className={styles.details}>
        <summary>
          <span>{t("settings.moreNotificationSettings")}</span>
          <span className={styles.chevron}>
            <Icon name="chevron-down" size="sm" />
          </span>
        </summary>
        <div className={`${styles.fields} ${styles.detailFields}`}>
          <Field
            label={t("settings.timezone")}
            type="text"
            value={form.timezone}
            onChange={(event) => update({ timezone: event.currentTarget.value })}
          />
          <Field
            label={t("settings.maxNotifications")}
            type="number"
            min={1}
            max={100}
            value={form.maxNotificationsPerDay}
            onChange={(event) => update({ maxNotificationsPerDay: event.currentTarget.value })}
          />
          <Field
            label={t("settings.minInterval")}
            type="number"
            min={1}
            max={1440}
            value={form.minIntervalMinutes}
            onChange={(event) => update({ minIntervalMinutes: event.currentTarget.value })}
          />
        </div>
      </details>
    </Card>
  );
}
