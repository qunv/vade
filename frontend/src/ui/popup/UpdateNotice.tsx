import { useState, useSyncExternalStore } from "react";
import { useI18n } from "../i18n";
import { usePopupHost } from "./host";
import styles from "./Popup.module.css";

/** Shown when the worker was replaced under an open popup. Reloading never replays a password. */
export function UpdateNotice() {
  const { t } = useI18n();
  const host = usePopupHost();
  const required = useSyncExternalStore(host.updateRequired.subscribe, host.updateRequired.get);
  const [failed, setFailed] = useState(false);
  if (!required) return null;

  function reload() {
    for (const input of document.querySelectorAll<HTMLInputElement>('input[type="password"]')) input.value = "";
    try {
      host.reload();
    } catch {
      setFailed(true);
    }
  }

  return (
    <aside className={styles.updateNotice} role="alert">
      <p>{t(failed ? "errors.extensionReloadManually" : "errors.extensionUpdateRequired")}</p>
      <button type="button" disabled={failed} onClick={reload}>
        {t("common.reloadVade")}
      </button>
    </aside>
  );
}
