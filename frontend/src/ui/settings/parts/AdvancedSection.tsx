import { Field } from "../../components/Field";
import { Icon } from "../../components/Icon";
import { useI18n } from "../../i18n";
import styles from "../Settings.module.css";
import type { FormSectionProps } from "./FormSectionProps";

export function AdvancedSection({ form, update }: FormSectionProps) {
  const { t } = useI18n();
  return (
    <details id="settings-advanced" className={`${styles.card} ${styles.disclosure}`} tabIndex={-1}>
      <summary>
        <span>
          <span className="eyebrow">{t("settings.advanced")}</span>
          <strong>{t("settings.fsrs")}</strong>
        </span>
        <span className={styles.disclosureMeta}>
          {t("settings.desiredRetention", { value: form.desiredRetention })}
        </span>
        <span className={styles.chevron}>
          <Icon name="chevron-down" size="sm" />
        </span>
      </summary>
      <div className={styles.advancedBody}>
        <Field
          label={t("settings.desiredRetentionLabel")}
          hint={t("settings.desiredRetentionCopy")}
          type="number"
          min={0.6}
          max={0.99}
          step={0.01}
          required
          value={form.desiredRetention}
          onChange={(event) => update({ desiredRetention: event.currentTarget.value })}
        />
      </div>
    </details>
  );
}
