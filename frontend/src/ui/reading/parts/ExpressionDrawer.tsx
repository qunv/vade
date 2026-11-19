import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { messageKeyFor } from "../../../core/api/errors";
import { articleExpressionSelection, type ReadingArticle } from "../../../core/reading/reading-ui";
import { useCaptureService } from "../../capture/useCaptureService";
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
  onSaved,
  onClose,
}: {
  article: ReadingArticle;
  savedIds: ReadonlySet<string>;
  onSaved: (articleId: string, ids: readonly string[]) => void;
  onClose: () => void;
}) {
  const { t, plural } = useI18n();
  const capture = useCaptureService();
  const toast = useToast();
  const queryClient = useQueryClient();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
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

  const pending = [...selected].filter((id) => !savedIds.has(id));
  const count = pending.length;

  async function add() {
    if (!capture || busy) return;
    const chosen = articleExpressionSelection(expressions, new Set(pending));
    if (!chosen.length) return;
    setBusy(true);
    try {
      const result = await capture.captureReading(article, chosen);
      // Only report what reached the Library (or is safely queued); a rejected
      // expression stays selectable instead of being shown as saved.
      if (result.saved.length) {
        toast(t("reading.addedToast", { count: result.saved.length }), "success");
        onSaved(String(article.id ?? ""), result.saved);
      }
      if (result.rejected.length) toast(t("errors.vocabInvalidCapture"), "error");
      setSelected(new Set(result.rejected));
      void queryClient.invalidateQueries({ queryKey: ["library"] });
      void queryClient.invalidateQueries({ queryKey: ["home"] });
    } catch (error) {
      toast(t(messageKeyFor(error)), "error");
    } finally {
      setBusy(false);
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
              const isSelected = selected.has(id) && !saved;
              const kind = KIND_KEYS[String(expression.kind ?? "WORD").toUpperCase()] ?? "word";
              const meaning = String(expression.meaning ?? "").trim();
              const language = String(expression.meaning_language ?? "").trim();
              return (
                <label
                  key={id || index}
                  className={`${styles.expression} ${saved ? styles.saved : ""} ${isSelected ? styles.selected : ""}`}
                >
                  <input
                    type="checkbox"
                    aria-label={t("reading.expressionA11y", { expression: expression.text ?? "" })}
                    checked={saved || isSelected}
                    disabled={saved}
                    onChange={(event) => toggle(id, event.target.checked)}
                  />
                  <span>
                    <strong>{expression.text ?? ""}</strong>
                    {meaning ? (
                      <span className={styles.expressionMeaning} lang={language || undefined}>
                        {meaning}
                      </span>
                    ) : null}
                    <small>
                      {[t(`reading.expressionKind.${kind}`), expression.cefr_level ?? ""].filter(Boolean).join(" · ")}
                    </small>
                  </span>
                </label>
              );
            })}
          </div>
          <div className={styles.saveRow}>
            <span className={styles.selectionState} role="status" aria-live="polite">
              {count
                ? t("reading.selectedCount", { count })
                : savedIds.size
                  ? t("reading.savedCount", { count: savedIds.size })
                  : t("reading.noneSelected")}
            </span>
            <Button
              variant="primary"
              disabled={count === 0 || !capture}
              busyLabel={busy ? t("reading.adding") : null}
              onClick={() => void add()}
            >
              {count ? t("reading.addSelectedCount", { count }) : t("reading.addSelected")}
            </Button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
