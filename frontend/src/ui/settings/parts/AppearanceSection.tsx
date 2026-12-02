import type { LocalePreference } from "../../../core/i18n/types";
import type { ThemeMode } from "../../../core/theme/theme";
import { Card } from "../../components/Card";
import { Icon, type IconName } from "../../components/Icon";
import { useGameMotion } from "../../game/useGameMotion";
import { useI18n } from "../../i18n";
import { useSettings } from "../../settings";
import styles from "../Settings.module.css";

const THEMES: readonly { mode: ThemeMode; label: string; copy: string; icon: IconName }[] = [
  { mode: "system", label: "settings.themeSystem", copy: "settings.themeSystemCopy", icon: "monitor" },
  { mode: "light", label: "settings.themeLight", copy: "settings.themeLightCopy", icon: "sun" },
  { mode: "dark", label: "settings.themeDark", copy: "settings.themeDarkCopy", icon: "moon" },
];
const LANGUAGES: readonly { locale: LocalePreference; key: string }[] = [
  { locale: "system", key: "settings.languageSystem" },
  { locale: "en", key: "settings.languageEnglish" },
  { locale: "vi", key: "settings.languageVietnamese" },
];

/** Device-local choices: they apply immediately and never touch the server. */
export function AppearanceSection() {
  const { t } = useI18n();
  const [settings, save] = useSettings();
  const motion = useGameMotion();
  return (
    <Card id="settings-appearance" className={styles.section} tabIndex={-1} aria-labelledby="settings-appearance-title">
      <div className={styles.sectionHead}>
        <span className="eyebrow">{t("settings.appearance")}</span>
        <h2 id="settings-appearance-title">{t("settings.themeLanguage")}</h2>
        <p className="muted">{t("settings.themeCopy")}</p>
      </div>
      <div className={styles.block}>
        <h3>{t("settings.chooseTheme")}</h3>
        <fieldset className={styles.themeGroup}>
          <legend className="sr-only">{t("settings.chooseTheme")}</legend>
          {THEMES.map(({ mode, label, copy, icon }) => (
            <label key={mode} className={styles.themeChoice}>
              <input
                type="radio"
                name="theme_mode"
                value={mode}
                checked={settings.themeMode === mode}
                onChange={() => save({ themeMode: mode })}
              />
              <Icon name={icon} />
              <span>
                <strong>{t(label)}</strong>
                <small>{t(copy)}</small>
              </span>
            </label>
          ))}
        </fieldset>
      </div>
      <div className={styles.row}>
        <div>
          <h3>{t("settings.appLanguage")}</h3>
          <p>{t("settings.appLanguageCopy")}</p>
        </div>
        <label className={styles.controlLabel}>
          <span className="sr-only">{t("settings.appLanguage")}</span>
          <select
            className={styles.select}
            value={settings.uiLocale}
            onChange={(event) => {
              const next = LANGUAGES.find(({ locale }) => locale === event.currentTarget.value);
              if (next) save({ uiLocale: next.locale });
            }}
          >
            {LANGUAGES.map(({ locale, key }) => (
              <option key={locale} value={locale}>
                {t(key)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className={styles.row}>
        <div>
          <h3>
            <label htmlFor="settings-orbit-effects">{t("game.effects")}</label>
          </h3>
          <p id="settings-orbit-effects-description">{t("game.effectsCopy")}</p>
          {motion.mode === "system" && (
            <p id="settings-orbit-effects-status">
              {t(motion.reduced ? "game.effectsSystemOff" : "game.effectsSystemOn")}
            </p>
          )}
        </div>
        <select
          id="settings-orbit-effects"
          className={styles.select}
          aria-describedby={
            motion.mode === "system"
              ? "settings-orbit-effects-description settings-orbit-effects-status"
              : "settings-orbit-effects-description"
          }
          value={motion.mode}
          onChange={(event) => motion.select(event.currentTarget.value)}
        >
          <option value="system">{t("game.effectsSystem")}</option>
          <option value="on">{t("game.effectsOn")}</option>
          <option value="off">{t("game.effectsOff")}</option>
        </select>
      </div>
    </Card>
  );
}
