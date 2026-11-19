import { useState } from "react";
import { useNavigate } from "react-router";
import type { LocalePreference } from "../../core/i18n/types";
import type { ThemeMode } from "../../core/theme/theme";
import { useAuthState } from "../auth";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Icon, type IconName } from "../components/Icon";
import { useToast } from "../components/Toast";
import { useI18n } from "../i18n";
import { usePlatform } from "../PlatformContext";
import { useSettings } from "../settings";
import styles from "./Screen.module.css";

const THEMES: readonly { mode: ThemeMode; key: string; icon: IconName }[] = [
  { mode: "system", key: "settings.themeSystem", icon: "monitor" },
  { mode: "light", key: "settings.themeLight", icon: "sun" },
  { mode: "dark", key: "settings.themeDark", icon: "moon" },
];
const LANGUAGES: readonly { locale: LocalePreference; key: string }[] = [
  { locale: "system", key: "settings.languageSystem" },
  { locale: "en", key: "settings.languageEnglish" },
  { locale: "vi", key: "settings.languageVietnamese" },
];

/** P2 subset of Settings: appearance, UI language and sign-out. The rest lands in P3. */
export function SettingsScreen() {
  const { t } = useI18n();
  const { auth } = usePlatform();
  const state = useAuthState();
  const [settings, save] = useSettings();
  const toast = useToast();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    await auth.signOut();
    toast(t("web.signedOutNotice"));
    void navigate("/signin", { replace: true });
  }

  return (
    <>
      <header className={styles.pageHead}>
        <h1>{t("nav.settings")}</h1>
      </header>
      <div className={styles.settingsGrid}>
        <Card aria-labelledby="settings-theme">
          <h2 id="settings-theme">{t("settings.themeLanguage")}</h2>
          <p className="muted">{t("settings.themeCopy")}</p>
          <div className={styles.choices} role="group" aria-labelledby="settings-theme">
            {THEMES.map(({ mode, key, icon }) => (
              <Button
                key={mode}
                className={styles.choice}
                aria-pressed={settings.themeMode === mode}
                onClick={() => save({ themeMode: mode })}
              >
                <Icon name={icon} size="sm" />
                {t(key)}
              </Button>
            ))}
          </div>
          <div className={styles.choices} role="group" aria-label={t("settings.themeLanguage")}>
            {LANGUAGES.map(({ locale, key }) => (
              <Button
                key={locale}
                className={styles.choice}
                aria-pressed={settings.uiLocale === locale}
                onClick={() => save({ uiLocale: locale })}
              >
                {t(key)}
              </Button>
            ))}
          </div>
        </Card>
        <Card>
          <div className={styles.account}>
            <div>
              <h2>{state.status === "signedIn" ? state.user.displayName || state.user.email : ""}</h2>
              <p className="muted">{state.status === "signedIn" ? state.user.email : ""}</p>
            </div>
            <Button busyLabel={signingOut ? t("common.saving") : null} onClick={() => void signOut()}>
              <Icon name="logout" size="sm" />
              {t("auth.signOut")}
            </Button>
          </div>
        </Card>
      </div>
    </>
  );
}
