import { useState, type FormEvent } from "react";
import { permissionPatternForBaseUrl } from "../../core/extension/settings";
import iconsUrl from "../assets/icons.svg";
import { Button } from "../components/Button";
import { Field } from "../components/Field";
import { Icon } from "../components/Icon";
import { useI18n } from "../i18n";
import { usePlatform } from "../PlatformContext";
import { UserFacingError, type PopupActions } from "./feedback";
import { usePopupHost } from "./host";
import styles from "./Popup.module.css";

const SMART_CAPTURE_ORIGINS = ["https://*/*"] as const;

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className={styles.toggle}>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.currentTarget.checked)} />
      <span>
        <strong>{label}</strong>
        <small>{hint}</small>
      </span>
    </label>
  );
}

/**
 * Browser capture settings with an explicit Save. The form is seeded from the persisted
 * values every time the panel opens, so closing with Done behaves like a discard.
 */
export function SettingsPanel({ actions, onDone }: { actions: PopupActions; onDone: () => void }) {
  const { t } = useI18n();
  const { auth } = usePlatform();
  const host = usePopupHost();
  const { busy, run, notify } = actions;
  const [form, setForm] = useState(() => host.settings.get());

  async function toggleSmartCapture(enabled: boolean) {
    if (!enabled) {
      setForm((current) => ({ ...current, smartCaptureEnabled: false }));
      return;
    }
    // Asked straight from the click so Chrome accepts the user gesture.
    const granted = await host.requestOrigins(SMART_CAPTURE_ORIGINS);
    setForm((current) => ({ ...current, smartCaptureEnabled: granted }));
    if (!granted) notify(t("settings.permissionSelection"), "error");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await run(async () => {
      const pattern = permissionPatternForBaseUrl(form.apiBaseUrl);
      if (pattern.startsWith("https://") && !(await host.requestOrigins([pattern]))) {
        throw new UserFacingError(t("settings.permissionApi"));
      }
      if (form.smartCaptureEnabled && !(await host.requestOrigins(SMART_CAPTURE_ORIGINS))) {
        throw new UserFacingError(t("settings.permissionSelection"));
      }
      const previousBase = host.settings.get().apiBaseUrl;
      const saved = await host.settings.save({
        apiBaseUrl: form.apiBaseUrl,
        sourceLanguage: form.sourceLanguage,
        translationLanguage: form.translationLanguage,
        savePageUrl: form.savePageUrl,
        savePageTitle: form.savePageTitle,
        saveContext: form.saveContext,
        smartCaptureEnabled: form.smartCaptureEnabled,
      });
      if (saved.apiBaseUrl !== previousBase) await auth.restore();
      notify(t("settings.saved"), "success");
    });
  }

  return (
    <section className={styles.card} aria-labelledby="popup-settings-title">
      <div className={styles.settingsHeader}>
        <div>
          <span className="eyebrow">{t("settings.browser")}</span>
          <h2 id="popup-settings-title">{t("settings.capture.title")}</h2>
          <p className="muted">{t("settings.capture.description")}</p>
        </div>
        <Button variant="text" onClick={onDone}>
          {t("common.done")}
        </Button>
      </div>
      <form className={styles.stack} onSubmit={(event) => void save(event)}>
        <fieldset className={styles.group}>
          <legend>{t("settings.captureLanguages")}</legend>
          <div className={styles.twoCol}>
            <label className={styles.label}>
              <span>{t("settings.learningLanguage")}</span>
              <span className={styles.languageSelect}>
                <svg className={styles.flag} aria-hidden="true">
                  <use href={`${iconsUrl}#flag-en`} />
                </svg>
                <select
                  value={form.sourceLanguage}
                  aria-describedby="capture-languages-help"
                  onChange={(event) => setForm({ ...form, sourceLanguage: event.currentTarget.value })}
                  required
                >
                  <option value="en">{t("settings.languageEnglish")}</option>
                </select>
                <Icon name="chevron-down" size="sm" />
              </span>
            </label>
            <label className={styles.label}>
              <span>{t("settings.meaningLanguage")}</span>
              <span className={styles.languageSelect}>
                <svg className={styles.flag} aria-hidden="true">
                  <use href={`${iconsUrl}#flag-vi`} />
                </svg>
                <select
                  value={form.translationLanguage}
                  aria-describedby="capture-languages-help"
                  onChange={(event) => setForm({ ...form, translationLanguage: event.currentTarget.value })}
                  required
                >
                  <option value="vi">{t("settings.languageVietnamese")}</option>
                </select>
                <Icon name="chevron-down" size="sm" />
              </span>
            </label>
          </div>
          <p id="capture-languages-help" className="muted">
            {t("settings.captureLanguagesCopy")}
          </p>
        </fieldset>
        <fieldset className={styles.group}>
          <legend>{t("settings.smartCapture")}</legend>
          <ToggleRow
            label={t("settings.selectionBubble")}
            hint={t("settings.selectionBubbleCopy")}
            checked={form.smartCaptureEnabled}
            onChange={(enabled) => void toggleSmartCapture(enabled)}
          />
        </fieldset>
        <details className={styles.extras}>
          <summary>{t("settings.capturePrivacy")}</summary>
          <div className={styles.extraFields}>
            <ToggleRow
              label={t("settings.savePageUrl")}
              hint={t("settings.savePageUrlCopy")}
              checked={form.savePageUrl}
              onChange={(savePageUrl) => setForm({ ...form, savePageUrl })}
            />
            <ToggleRow
              label={t("settings.savePageTitle")}
              hint={t("settings.savePageTitleCopy")}
              checked={form.savePageTitle}
              onChange={(savePageTitle) => setForm({ ...form, savePageTitle })}
            />
            <ToggleRow
              label={t("settings.saveContext")}
              hint={t("settings.saveContextCopy")}
              checked={form.saveContext}
              onChange={(saveContext) => setForm({ ...form, saveContext })}
            />
          </div>
        </details>
        <details className={styles.extras}>
          <summary>
            <span>{t("settings.advanced")}</span>
            <Icon name="chevron-down" size="sm" />
          </summary>
          <div className={styles.extraFields}>
            <h3>{t("settings.serverConnection")}</h3>
            <p className="muted">{t("settings.serverConnectionCopy")}</p>
            <Field
              label={t("settings.apiUrl")}
              type="url"
              name="apiBaseUrl"
              value={form.apiBaseUrl}
              onChange={(event) => setForm({ ...form, apiBaseUrl: event.currentTarget.value })}
              required
            />
          </div>
        </details>
        <Button type="submit" variant="primary" block disabled={busy}>
          {t("settings.saveSettings")}
        </Button>
      </form>
    </section>
  );
}
