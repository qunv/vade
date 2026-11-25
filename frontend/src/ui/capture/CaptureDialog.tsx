import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useImperativeHandle, useRef, useState, type FormEvent, type Ref } from "react";
import { messageKeyFor } from "../../core/api/errors";
import { normalizeSenseTerm, shouldPreviewSenses, type SensePreview } from "../../core/capture/capture-service";
import { Button } from "../components/Button";
import { Icon } from "../components/Icon";
import { EnglishDefinitionTag, isEnglishDefinition } from "../components/EnglishDefinitionTag";
import { WiktionaryCredit } from "../components/WiktionaryCredit";
import { useToast } from "../components/Toast";
import { useI18n } from "../i18n";
import styles from "./Capture.module.css";
import { useCaptureService } from "./useCaptureService";

const SENSE_PREVIEW_DEBOUNCE_MS = 650;

export interface CaptureDialogHandle {
  /** Opens the dialog, optionally prefilled with a word to look up and save. */
  open(initialText?: string): void;
}

interface Preview {
  readonly term: string;
  readonly senses: readonly SensePreview[];
}

/**
 * "Save a word" (manual capture), the web counterpart of the popup's capture
 * form: optional dictionary sense choice, personal meaning and note. Saving
 * goes through the durable capture outbox, so it works offline too. Saving a
 * word never starts learning it; that stays a separate, explicit step.
 */
export function CaptureDialog({ ref }: { ref?: Ref<CaptureDialogHandle> }) {
  const i18n = useI18n();
  const { t } = i18n;
  const capture = useCaptureService();
  const toast = useToast();
  const queryClient = useQueryClient();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [choice, setChoice] = useState<{ term: string; position: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);

  useImperativeHandle(ref, () => ({
    open(initialText?: string) {
      const dialog = dialogRef.current;
      if (!dialog) return;
      if (initialText !== undefined) setText(initialText);
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
      textRef.current?.focus();
    },
  }));

  const term = normalizeSenseTerm(text);
  const wantsPreview = Boolean(capture) && shouldPreviewSenses(term);

  // Look up dictionary senses after typing pauses; stale answers are ignored by term.
  useEffect(() => {
    if (!capture || !wantsPreview) return;
    let active = true;
    const timer = window.setTimeout(() => {
      capture
        .previewSenses(term)
        .then((senses) => {
          if (active) setPreview({ term, senses });
        })
        .catch(() => {
          if (active) setPreview({ term, senses: [] });
        });
    }, SENSE_PREVIEW_DEBOUNCE_MS);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [capture, wantsPreview, term]);

  const senses = wantsPreview && preview?.term === term ? preview.senses : [];
  const lookingUp = wantsPreview && preview?.term !== term;
  const recommended = senses.find((sense) => sense.recommended) ?? senses[0] ?? null;
  const selectedPosition = choice?.term === term ? choice.position : (recommended?.position ?? null);
  const selected = senses.find((sense) => sense.position === selectedPosition) ?? null;

  const close = () => {
    const dialog = dialogRef.current;
    if (dialog && typeof dialog.close === "function") dialog.close();
    else dialog?.removeAttribute("open");
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!capture || busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const result = await capture.captureManual({
        text,
        customMeaning: String(data.get("customMeaning") ?? ""),
        personalNote: String(data.get("personalNote") ?? ""),
        preferredSense: selected
          ? {
              position: selected.position,
              part_of_speech: selected.part_of_speech ?? "",
              definition_en: selected.definition_en ?? "",
            }
          : null,
      });
      if (result.outcome === "failed") {
        setError(t("errors.vocabInvalidCapture"));
        return;
      }
      toast(
        t(result.outcome === "pending" ? "capture.savedPending" : "capture.saved"),
        result.outcome === "pending" ? "info" : "success",
      );
      void queryClient.invalidateQueries({ queryKey: ["library"] });
      void queryClient.invalidateQueries({ queryKey: ["home"] });
      // Ready for the next word, like the popup.
      setText("");
      setPreview(null);
      setChoice(null);
      setFormKey((key) => key + 1);
      textRef.current?.focus();
    } catch (caught) {
      setError(t(messageKeyFor(caught)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialogRef} className={styles.dialog} aria-labelledby={titleId}>
      <div className={styles.body}>
        <div className={styles.head}>
          <div>
            <span className="eyebrow">{t("capture.quick")}</span>
            <h2 id={titleId}>{t("capture.worthRemembering")}</h2>
          </div>
          <button type="button" className={styles.close} aria-label={t("common.close")} onClick={close}>
            <Icon name="x" size="sm" />
          </button>
        </div>
        <form key={formKey} className={styles.form} onSubmit={(event) => void submit(event)}>
          {error ? (
            <p className={styles.alert} role="alert">
              {error}
            </p>
          ) : null}
          <label className={styles.label}>
            <span>{t("capture.wordOrPhrase")}</span>
            <textarea
              ref={textRef}
              name="text"
              rows={2}
              maxLength={1024}
              placeholder={t("capture.termPlaceholder")}
              value={text}
              onChange={(event) => setText(event.target.value)}
              required
            />
          </label>
          {lookingUp || senses.length ? (
            <section className={styles.senses} aria-live="polite">
              <div className={styles.sensesHead}>
                <span>{t("capture.chooseMeaning")}</span>
                <small>
                  {lookingUp
                    ? t("capture.lookingUp")
                    : t(senses.length > 1 ? "capture.pickSense" : "capture.suggested")}
                </small>
              </div>
              {senses.map((sense) => {
                // An English-definition sense already shows the definition as its title.
                const detail = isEnglishDefinition(sense.source_name)
                  ? sense.example_sentence || ""
                  : sense.definition_en || sense.example_sentence || "";
                const synonyms = (sense.synonyms ?? [])
                  .map((value) => String(value).trim())
                  .filter(Boolean)
                  .slice(0, 4);
                return (
                  <label key={sense.position} className={styles.sense}>
                    <input
                      type="radio"
                      name="capture-sense"
                      checked={sense.position === selectedPosition}
                      onChange={() => setChoice({ term, position: sense.position })}
                    />
                    <span className={styles.senseCopy}>
                      <span className={styles.senseTitle}>
                        <strong lang={isEnglishDefinition(sense.source_name) ? "en" : undefined}>
                          {sense.meaning_text || sense.definition_text || t("capture.meaningFallback")}
                        </strong>
                        <EnglishDefinitionTag source={sense.source_name} />
                        {sense.part_of_speech ? <small>{sense.part_of_speech}</small> : null}
                      </span>
                      {detail ? <small>{detail}</small> : null}
                      {synonyms.length ? <small>{t("capture.synonyms", { items: synonyms.join(", ") })}</small> : null}
                    </span>
                  </label>
                );
              })}
              <WiktionaryCredit sources={senses.map((sense) => sense.source_name)} />
            </section>
          ) : null}
          <details className={styles.extras}>
            <summary>
              <span>{t("capture.addMeaningOrNote")}</span>
              <small>{t("common.optional")}</small>
              <Icon name="chevron-down" size="sm" />
            </summary>
            <div className={styles.extraFields}>
              <label className={styles.label}>
                <span>{t("capture.personalMeaning")}</span>
                <textarea
                  name="customMeaning"
                  rows={2}
                  maxLength={8192}
                  placeholder={t("capture.personalMeaningPlaceholder")}
                />
              </label>
              <label className={styles.label}>
                <span>{t("capture.memoryNote")}</span>
                <textarea
                  name="personalNote"
                  rows={2}
                  maxLength={8192}
                  placeholder={t("capture.memoryNotePlaceholder")}
                />
              </label>
            </div>
          </details>
          <Button
            type="submit"
            variant="primary"
            block
            busyLabel={busy ? t("common.saving") : null}
            disabled={!capture}
          >
            {t("capture.saveWord")}
          </Button>
        </form>
      </div>
    </dialog>
  );
}
