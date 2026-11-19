import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { useI18n } from "../i18n";
import { usePlatform } from "../PlatformContext";
import styles from "./Screen.module.css";

/** Full-page state while the session restores, or when the server is unreachable. */
export function SessionStatus({ message }: { message?: string }) {
  const { t } = useI18n();
  return (
    <div className={styles.center}>
      <EmptyState role="status" title={message ?? t("web.session.restoring")} />
    </div>
  );
}

export function SessionUnavailable() {
  const { t } = useI18n();
  const { auth } = usePlatform();
  return (
    <div className={styles.center}>
      <EmptyState
        role="alert"
        title={t("web.session.unavailable")}
        actions={
          <Button variant="primary" onClick={() => void auth.restore()}>
            {t("common.tryAgain")}
          </Button>
        }
      >
        {t("errors.network")}
      </EmptyState>
    </div>
  );
}
