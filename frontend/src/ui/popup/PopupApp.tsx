import { useCallback, useEffect, useMemo, useState } from "react";
import { isExtensionUpdateRequired } from "../../core/extension/update-required";
import { safeWebPath } from "../../core/extension/messages";
import brandMarkUrl from "../assets/brand-mark.svg";
import { useAuthState } from "../auth";
import { Icon } from "../components/Icon";
import { useI18n } from "../i18n";
import { usePlatform } from "../PlatformContext";
import { AuthCard } from "./AuthCard";
import { CapturePanel } from "./CapturePanel";
import { errorText, type MessageKind, type PopupActions, type PopupMessage } from "./feedback";
import { usePopupHost } from "./host";
import styles from "./Popup.module.css";
import { SettingsPanel } from "./SettingsPanel";
import { SyncBar, type QueueState } from "./SyncBar";
import { UpdateNotice } from "./UpdateNotice";

/** The browser-action popup: sign in, quick capture, shortcuts into the web app, and capture settings. */
export function PopupApp() {
  const { t } = useI18n();
  const host = usePopupHost();
  const { auth } = usePlatform();
  const state = useAuthState();
  const [view, setView] = useState<"main" | "settings">("main");
  const [message, setMessage] = useState<PopupMessage | null>(null);
  const [busy, setBusy] = useState(false);
  const [queue, setQueue] = useState<QueueState>({ kind: "unknown" });

  const refreshQueue = useCallback(() => {
    host
      .send("outbox.status", {})
      .then((status) => setQueue({ kind: "ready", pending: status.pending, failed: status.failed }))
      .catch(() => setQueue({ kind: "unavailable" }));
  }, [host]);

  useEffect(() => {
    if (state.status !== "loading") refreshQueue();
  }, [state.status, refreshQueue]);

  const run = useCallback(
    async (action: () => Promise<void>) => {
      setBusy(true);
      setMessage(null);
      try {
        await action();
      } catch (error) {
        // An outdated worker has its own notice; every other failure is shown inline.
        if (!isExtensionUpdateRequired(error)) setMessage({ text: errorText(error, t), kind: "error" });
      } finally {
        setBusy(false);
      }
    },
    [t],
  );
  const notify = useCallback((text: string, kind: MessageKind) => setMessage({ text, kind }), []);
  const actions = useMemo<PopupActions>(() => ({ busy, notify, run }), [busy, notify, run]);

  /** Opens a web path signed in through the worker's handoff, then closes the popup. */
  const openWeb = (next: string) =>
    run(async () => {
      await host.send("web.open", { next: safeWebPath(next) });
      host.closeWindow();
    });

  const signedIn = state.status === "signedIn";
  return (
    <main className={styles.shell}>
      <header className={styles.topbar}>
        <div className={styles.brand}>
          <img src={brandMarkUrl} width={36} height={36} alt="" />
          <div>
            <h1>Vade</h1>
            <p>{t("brand.tagline")}</p>
          </div>
        </div>
        <div className={styles.topActions}>
          <button
            type="button"
            className={styles.iconButton}
            title={t("popup.openToday")}
            aria-label={t("popup.openTodayA11y")}
            disabled={busy}
            onClick={() => void openWeb("/home")}
          >
            <Icon name="external" size="sm" />
          </button>
          <button
            type="button"
            className={styles.iconButton}
            title={t("popup.browserSettings")}
            aria-label={t("popup.openBrowserSettings")}
            disabled={busy}
            onClick={() => setView("settings")}
          >
            <Icon name="settings" size="sm" />
          </button>
        </div>
      </header>

      <UpdateNotice />

      {view === "settings" ? (
        <SettingsPanel actions={actions} onDone={() => setView("main")} />
      ) : state.status === "loading" ? null : signedIn ? (
        <>
          <div className={styles.intro}>
            <div>
              <span className="eyebrow">{t("capture.quick")}</span>
              <h2>{t("capture.worthRemembering")}</h2>
              <p className={styles.account}>{state.user.displayName || state.user.email}</p>
            </div>
            <button
              type="button"
              className={styles.iconButton}
              title={t("auth.signOut")}
              aria-label={t("auth.signOut")}
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await auth.signOut();
                  notify(t("auth.signedOut"), "success");
                })
              }
            >
              <Icon name="logout" size="sm" />
            </button>
          </div>
          <CapturePanel actions={actions} onSaved={refreshQueue} />
          <nav className={styles.shortcuts} aria-label={t("popup.continueA11y")}>
            <button type="button" className={styles.shortcut} disabled={busy} onClick={() => void openWeb("/review")}>
              <Icon name="review" size="sm" />
              <span>
                <strong>{t("study.title")}</strong>
                <small>{t("study.reviewReady")}</small>
              </span>
            </button>
            <button type="button" className={styles.shortcut} disabled={busy} onClick={() => void openWeb("/library")}>
              <Icon name="library" size="sm" />
              <span>
                <strong>{t("library.title")}</strong>
                <small>{t("library.findSaved")}</small>
              </span>
            </button>
          </nav>
        </>
      ) : (
        <AuthCard actions={actions} />
      )}

      <SyncBar queue={queue} authenticated={signedIn} actions={actions} onChanged={refreshQueue} />
      <p className={`${styles.message} ${message ? styles[message.kind] : ""}`} role="status" aria-live="polite">
        {message?.text}
      </p>
    </main>
  );
}
