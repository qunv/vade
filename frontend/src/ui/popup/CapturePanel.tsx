import { useEffect, useState, type FormEvent } from "react";
import { normalizeSenseTerm, shouldPreviewSenses, type SensePreview } from "../../core/capture/capture-service";
import { Button } from "../components/Button";
import { Icon } from "../components/Icon";
import { EnglishDefinitionTag, isEnglishDefinition } from "../components/EnglishDefinitionTag";
import { WiktionaryCredit } from "../components/WiktionaryCredit";
import { useI18n } from "../i18n";
import type { PopupActions } from "./feedback";
import { usePopupHost } from "./host";
import styles from "./Popup.module.css";

const SENSE_PREVIEW_DEBOUNCE_MS = 650;

interface Preview {
  readonly term: string;
  readonly senses: readonly SensePreview[];
}

/** Quick capture: optional dictionary sense choice, personal meaning and note. */
export function CapturePanel({ actions, onSaved }: { actions: PopupActions; onSaved: () => void }) {
  const { t } = useI18n();
  const host = usePopupHost();
  const { busy, run, notify } = actions;
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [choice, setChoice] = useState<{ term: string; position: number } | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [saving, setSaving] = useState(false);

  const term = normalizeSenseTerm(text);
  const wantsPreview = shouldPreviewSenses(term);

  // Look up dictionary senses once typing pauses; answers for an older term are ignored.
  useEffect(() => {
    if (!wantsPreview) return;
    let active = true;
    const timer = window.setTimeout(() => {
      host
        .send("capture.senses.preview", { text: term })
        .then((senses) => {
          if (active) setPreview({ term, senses: Array.isArray(senses) ? senses : [] });
        })
        .catch(() => {
          if (active) setPreview({ term, senses: [] });
        });
    }, SENSE_PREVIEW_DEBOUNCE_MS);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [host, wantsPreview, term]);

  const senses = wantsPreview && preview?.term === term ? preview.senses : [];
  const lookingUp = wantsPreview && preview?.term !== term;
  const recommended = senses.find((sense) => sense.recommended) ?? senses[0] ?? null;
  const selectedPosition = choice?.term === term ? choice.position : (recommended?.position ?? null);
  const selected = senses.find((sense) => sense.position === selectedPosition) ?? null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setSaving(true);
    try {
      await run(async () => {
        const { outcome } = await host.send("capture.manual", {
          capture: {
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
          },
        });
        onSaved();
        if (outcome === "failed") {
          notify(t("errors.vocabInvalidCapture"), "error");
          return;
        }
        // Ready for the next word.
        setText("");
        setPreview(null);
        setChoice(null);
        setFormKey((key) => key + 1);
        notify(
          t(outcome === "pending" ? "capture.savedPending" : "capture.saved"),
          outcome === "pending" ? "pending" : "success",
        );
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={styles.card}>
      <form key={formKey} className={styles.stack} onSubmit={(event) => void submit(event)}>
        <label className={styles.label}>
          <span>{t("capture.wordOrPhrase")}</span>
          <textarea
            className={styles.captureText}
            name="text"
            rows={2}
            maxLength={1024}
            placeholder={t("capture.termPlaceholder")}
            value={text}
            onChange={(event) => setText(event.currentTarget.value)}
            required
            autoFocus
          />
        </label>
        {lookingUp || senses.length ? (
          <section className={styles.senses} aria-live="polite">
            <div className={styles.sensesHead}>
              <span>{t("capture.chooseMeaning")}</span>
              <small>
                {lookingUp ? t("capture.lookingUp") : t(senses.length > 1 ? "capture.pickSense" : "capture.suggested")}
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
        <Button type="submit" variant="primary" block disabled={busy} busyLabel={saving ? t("common.saving") : null}>
          {t("capture.saveWord")}
        </Button>
      </form>
      <p className={styles.hint}>
        <Icon name="info" size="sm" />
        <span>{t("capture.tipHighlight")}</span>
      </p>
    </section>
  );
}
