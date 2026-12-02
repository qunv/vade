import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { messageKeyFor } from "../../../core/api/errors";
import type { ReadingCaptureResult } from "../../../core/capture/capture-service";
import {
  articleExpressionSelection,
  type ReadingArticle,
  type ReadingExpression,
} from "../../../core/reading/reading-ui";
import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { useToast } from "../../components/Toast";
import { useI18n } from "../../i18n";
import styles from "../Reading.module.css";

const KIND_KEYS: Record<string, string> = {
  COLLOCATION: "collocation",
  PHRASE: "phrase",
  IDIOM: "idiom",
};

/**
 * "What was worth keeping?": pick expressions from one article and add them to
 * the Library through the durable capture outbox. Mounted only while open.
 */
export function ExpressionDrawer({
  article,
  savedIds,
  queuedIds,
  failedIds,
  captureReady,
  retryAvailable,
  onAdd,
  onSync,
  onClose,
}: {
  article: ReadingArticle;
  savedIds: ReadonlySet<string>;
  queuedIds: ReadonlySet<string>;
  failedIds: ReadonlySet<string>;
  captureReady: boolean;
  retryAvailable: boolean;
  onAdd: (expressions: readonly ReadingExpression[]) => Promise<ReadingCaptureResult>;
  onSync: () => Promise<void>;
  onClose: () => void;
}) {
  const { t, plural } = useI18n();
  const toast = useToast();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const statusRef = useRef<HTMLSpanElement>(null);
  const titleId = useId();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [action, setAction] = useState<"add" | "sync" | null>(null);
  const busy = action !== null;
  const expressions = article.expressions ?? [];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    }
    titleRef.current?.focus({ preventScroll: true });
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = previousOverflow;
    };
  }, []);

  // Close the native dialog first so focus can return to the launcher right after.
  const close = () => {
    const dialog = dialogRef.current;
    if (dialog && typeof dialog.close === "function") dialog.close();
    else dialog?.removeAttribute("open");
    onClose();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    close();
  };
  const onBackdrop = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) close();
  };

  const selection = [...selected].filter((id) => !savedIds.has(id) && !queuedIds.has(id));
  const count = selection.length;

  async function add() {
    if (!captureReady || busy) return;
    const chosen = articleExpressionSelection(expressions, new Set(selection));
    if (!chosen.length) return;
    statusRef.current?.focus({ preventScroll: true });
    setAction("add");
    try {
      const { saved, pending, rejected } = await onAdd(chosen);
      if (saved.length) toast(plural("reading.addedToast", saved.length), "success");
      if (rejected.length) toast(t("reading.captureFailed"), "error");
      setSelected((current) => new Set([...current].filter((id) => !saved.includes(id) && !pending.includes(id))));
    } catch (error) {
      toast(t(messageKeyFor(error)), "error");
    } finally {
      setAction(null);
    }
  }

  async function sync() {
    statusRef.current?.focus({ preventScroll: true });
    setAction("sync");
    try {
      await onSync();
    } catch (error) {
      toast(t(messageKeyFor(error)), "error");
    } finally {
      setAction(null);
    }
  }

  const toggle = (id: string, checked: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });

  const meta = [
    String(article.publisher ?? "").trim(),
    article.difficulty ?? "",
    t("reading.readingTime", { minutes: article.reading_minutes || 0 }),
    plural("reading.usefulExpressions", expressions.length, { count: expressions.length }),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <dialog
      ref={dialogRef}
      className={styles.drawer}
      aria-labelledby={titleId}
      onKeyDown={onKeyDown}
      onClick={onBackdrop}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className={styles.drawerPanel}>
        <header className={styles.drawerHead}>
          <div>
            <span className="eyebrow">{t("reading.afterReading")}</span>
            <h2 id={titleId} ref={titleRef} tabIndex={-1}>
              {t("reading.keepExpressionsTitle")}
            </h2>
            <p className={styles.drawerArticle}>{article.title ?? ""}</p>
            <div className={styles.drawerMeta}>{meta}</div>
          </div>
          <button type="button" className={styles.drawerClose} aria-label={t("common.close")} onClick={close}>
            <Icon name="x" size="sm" />
          </button>
        </header>
        <div className={styles.drawerBody}>
          <p className={styles.vocabularyHint}>{t("reading.vocabularyCopy")}</p>
          <div className={styles.expressionList}>
            {expressions.map((expression, index) => {
              const id = String(expression.id ?? "");
              const saved = savedIds.has(id);
              const queued = queuedIds.has(id);
              const failed = failedIds.has(id);
              const isSelected = selected.has(id) && !saved && !queued;
              const meaningId = `${titleId}-meaning-${index}`;
              const statusId = `${titleId}-status-${index}`;
              const kind = KIND_KEYS[String(expression.kind ?? "WORD").toUpperCase()] ?? "word";
              const meaning = String(expression.meaning ?? "").trim();
              const language = String(expression.meaning_language ?? "").trim();
              const description = [meaning ? meaningId : "", queued || failed ? statusId : ""]
                .filter(Boolean)
                .join(" ");
              return (
                <label
                  key={id || index}
                  className={`${styles.expression} ${saved || queued ? styles.saved : ""} ${isSelected ? styles.selected : ""}`}
                >
                  <input
                    type="checkbox"
                    aria-label={t("reading.expressionA11y", { expression: expression.text ?? "" })}
                    aria-describedby={description || undefined}
                    checked={saved || queued || isSelected}
                    disabled={saved || queued || busy}
                    onChange={(event) => toggle(id, event.target.checked)}
                  />
                  <span>
                    <strong>{expression.text ?? ""}</strong>
                    {meaning ? (
                      <span id={meaningId} className={styles.expressionMeaning} lang={language || undefined}>
                        {meaning}
                      </span>
                    ) : null}
                    <small>
                      {[t(`reading.expressionKind.${kind}`), expression.cefr_level ?? ""].filter(Boolean).join(" · ")}
                    </small>
                    {queued || failed ? (
                      <small id={statusId} className={queued ? styles.queuedStatus : styles.failedStatus}>
                        {t(queued ? "reading.captureQueued" : "reading.captureFailed")}
                      </small>
                    ) : null}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
        <div className={styles.saveRow}>
          <span ref={statusRef} className={styles.selectionState} role="status" aria-live="polite" tabIndex={-1}>
            {[
              count ? t("reading.selectedCount", { count }) : "",
              savedIds.size ? t("reading.savedCount", { count: savedIds.size }) : "",
              queuedIds.size ? t("reading.queuedCount", { count: queuedIds.size }) : "",
              failedIds.size ? t("reading.failedCount", { count: failedIds.size }) : "",
            ]
              .filter(Boolean)
              .join(" · ") || t("reading.noneSelected")}
          </span>
          {queuedIds.size || retryAvailable ? (
            <Button
              disabled={busy}
              busyLabel={action === "sync" ? t("reading.syncing") : null}
              onClick={() => void sync()}
            >
              {t("reading.syncNow")}
            </Button>
          ) : null}
          {count || (!queuedIds.size && !retryAvailable) ? (
            <Button
              variant="primary"
              disabled={count === 0 || !captureReady || busy}
              busyLabel={action === "add" ? t("reading.adding") : null}
              onClick={() => void add()}
            >
              {count ? t("reading.addSelectedCount", { count }) : t("reading.addSelected")}
            </Button>
          ) : null}
        </div>
      </div>
    </dialog>
  );
}
