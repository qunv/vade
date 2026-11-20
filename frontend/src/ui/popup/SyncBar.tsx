import { useI18n } from "../i18n";
import { Button } from "../components/Button";
import type { PopupActions } from "./feedback";
import { usePopupHost } from "./host";
import styles from "./Popup.module.css";

export type QueueState =
  | { readonly kind: "unknown" }
  | { readonly kind: "ready"; readonly pending: number; readonly failed: number }
  | { readonly kind: "unavailable" };

export function SyncBar({
  queue,
  authenticated,
  actions,
  onChanged,
}: {
  queue: QueueState;
  authenticated: boolean;
  actions: PopupActions;
  onChanged: () => void;
}) {
  const { t } = useI18n();
  const host = usePopupHost();
  const queued = queue.kind === "ready" && (queue.pending > 0 || queue.failed > 0);
  if (queue.kind === "unknown" || (queue.kind === "ready" && !authenticated && !queued)) return null;
  if (queue.kind === "unavailable" && !authenticated) return null;

  async function retry() {
    await actions.run(async () => {
      const result = await host.send("outbox.flush", {});
      onChanged();
      const pending = result.capture.pending + result.review.pending;
      actions.notify(t(pending ? "sync.pending" : "sync.complete"), pending ? "pending" : "success");
    });
  }

  const ok = authenticated && queue.kind === "ready" && !queued;
  const label =
    queue.kind === "unavailable"
      ? t("sync.unavailable")
      : queued
        ? t("sync.status", { pending: queue.pending, failed: queue.failed })
        : t("sync.everything");
  return (
    <footer className={styles.syncBar}>
      <div className={styles.syncState}>
        <span className={`${styles.syncDot} ${ok ? styles.syncOk : ""}`} />
        <span>{label}</span>
      </div>
      {authenticated ? (
        <Button variant="text" disabled={actions.busy} onClick={() => void retry()}>
          {t("sync.now")}
        </Button>
      ) : null}
    </footer>
  );
}
