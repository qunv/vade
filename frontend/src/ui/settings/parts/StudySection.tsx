import { Card } from "../../components/Card";
import { Field } from "../../components/Field";
import { Icon } from "../../components/Icon";
import { useI18n } from "../../i18n";
import styles from "../Settings.module.css";
import type { FormSectionProps } from "./FormSectionProps";
import { ToggleRow } from "./ToggleRow";

export function StudySection({ form, update }: FormSectionProps) {
  const { t } = useI18n();
  return (
    <Card id="settings-learning" className={styles.section} tabIndex={-1} aria-labelledby="settings-learning-title">
      <div className={styles.sectionHead}>
        <span className="eyebrow">{t("settings.study")}</span>
        <h2 id="settings-learning-title">{t("settings.dailyStudy")}</h2>
        <p className="muted">{t("settings.dailyStudyCopy")}</p>
      </div>
      <div className={styles.preferenceGrid}>
        <section className={styles.preferenceGroup}>
          <h3>{t("settings.studyLoad")}</h3>
          <p>{t("settings.studyLoadCopy")}</p>
          <div className={styles.fields}>
            <Field
              label={t("settings.newWordsPerDay")}
              type="number"
              min={0}
              max={100}
              required
              value={form.newCardsPerDay}
              onChange={(event) => update({ newCardsPerDay: event.currentTarget.value })}
            />
            <Field
              label={t("settings.reviewGoal")}
              type="number"
              min={1}
              max={500}
              required
              value={form.reviewGoalPerDay}
              onChange={(event) => update({ reviewGoalPerDay: event.currentTarget.value })}
            />
          </div>
        </section>
        <section className={styles.preferenceGroup}>
          <h3>{t("settings.languagePair")}</h3>
          <p>{t("settings.languagePairCopy")}</p>
          <div className={styles.languagePair} role="group" aria-label={t("settings.languagePairValue")}>
            <strong>English</strong>
            <span aria-hidden="true">→</span>
            <strong>Vietnamese</strong>
          </div>
        </section>
        <section className={styles.preferenceGroup}>
          <h3>{t("settings.pronunciation")}</h3>
          <p>{t("settings.pronunciationCopy")}</p>
          <label className={styles.controlLabel}>
            {t("settings.voiceVariant")}
            <select
              className={styles.select}
              value={form.pronunciationLocale}
              onChange={(event) => update({ pronunciationLocale: event.currentTarget.value })}
            >
              <option value="en-US">English · US</option>
              <option value="en-GB">English · UK</option>
            </select>
          </label>
          <ToggleRow
            label={t("settings.autoPronunciation")}
            hint={t("settings.autoPronunciationCopy")}
            checked={form.autoPlayPronunciation}
            onChange={(autoPlayPronunciation) => update({ autoPlayPronunciation })}
          />
        </section>
      </div>
      <details className={styles.inlineDisclosure}>
        <summary>
          <span>
            <strong>{t("settings.practiceAdaptive")}</strong>
            <small>{t("settings.chooseExercises")}</small>
          </span>
          <span className={styles.chevron}>
            <Icon name="chevron-down" size="sm" />
          </span>
        </summary>
        <div className={styles.disclosureBody}>
          <p className="muted">{t("settings.practiceAdaptiveCopy")}</p>
          <ToggleRow
            label={t("settings.unlockHarder")}
            hint={t("settings.unlockHarderCopy")}
            checked={form.adaptiveCards}
            onChange={(adaptiveCards) => update({ adaptiveCards })}
          />
          <div className={styles.subsection}>
            <strong>{t("settings.unscoredPractice")}</strong>
            <ToggleRow
              label={t("settings.productiveRecall")}
              hint={t("settings.productiveRecallCopy")}
              checked={form.productiveRecall}
              onChange={(productiveRecall) => update({ productiveRecall })}
            />
            <ToggleRow
              label={t("settings.clozeContext")}
              hint={t("settings.clozeContextCopy")}
              checked={form.clozePractice}
              onChange={(clozePractice) => update({ clozePractice })}
            />
            <ToggleRow
              label={t("settings.listening")}
              hint={t("settings.listeningCopy")}
              checked={form.listeningPractice}
              onChange={(listeningPractice) => update({ listeningPractice })}
            />
            <ToggleRow
              label={t("settings.typing")}
              hint={t("settings.typingCopy")}
              checked={form.typingPractice}
              onChange={(typingPractice) => update({ typingPractice })}
            />
          </div>
        </div>
      </details>
    </Card>
  );
}
