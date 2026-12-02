import { useState, type FormEvent } from "react";
import { retryEnrichment, selectMeanings, updateVocabulary, type VocabularyDetail } from "../../../core/api/library";
import { meaningSelection, parseTags, senseSynonyms } from "../../../core/library/vocabulary";
import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { useToast } from "../../components/Toast";
import { useI18n } from "../../i18n";
import { usePlatform } from "../../PlatformContext";
import { MarkedSentence } from "../../words/MarkedSentence";
import styles from "../Detail.module.css";
import { statusLabel } from "./labels";
import { SynonymChips } from "./SynonymChips";
import { useDetailMutation } from "./useDetailMutation";
import { EnglishDefinitionTag, isEnglishDefinition } from "../../components/EnglishDefinitionTag";
import { WiktionaryCredit } from "../../components/WiktionaryCredit";

interface MeaningDraft {
  readonly selected: ReadonlySet<string>;
  readonly primary: string | null;
}

export function WordTab({ detail }: { detail: VocabularyDetail }) {
  return (
    <div className={styles.wordFlow}>
      <MeaningCard detail={detail} />
      <ContextCard detail={detail} />
      <MemoryCard detail={detail} />
      <DictionaryCard detail={detail} />
    </div>
  );
}

function MeaningCard({ detail }: { detail: VocabularyDetail }) {
  const { t } = useI18n();
  const { api } = usePlatform();
  const toast = useToast();
  const run = useDetailMutation(detail.id);
  const [draft, setDraft] = useState<MeaningDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const meanings = detail.meanings;
  const multiple = meanings.length > 1;
  const current: MeaningDraft = draft ?? {
    selected: new Set(meanings.filter((m) => m.selected).map((m) => m.id)),
    primary: meanings.find((m) => m.is_primary)?.id ?? null,
  };

  async function persist(next: MeaningDraft) {
    const payload = meaningSelection(meanings, next.selected, next.primary);
    if (!payload) {
      toast(t("word.keepMeaning"), "error");
      return;
    }
    setDraft({ selected: next.selected, primary: payload.find((m) => m.is_primary)?.id ?? null });
    setSaving(true);
    setSaved(false);
    const ok = await run(() => selectMeanings(api, detail.id, payload));
    setSaving(false);
    setSaved(ok);
    setDraft(null);
  }

  function toggle(id: string, checked: boolean) {
    const selected = new Set(current.selected);
    if (checked) selected.add(id);
    else selected.delete(id);
    void persist({ selected, primary: !checked && current.primary === id ? null : current.primary });
  }

  function choosePrimary(id: string) {
    void persist({ selected: new Set([...current.selected, id]), primary: id });
  }

  const status = saving ? t("word.savingSelection") : saved ? t("common.saved") : t("word.meaningAutoSave");
  return (
    <section className={styles.meaningCard + " " + styles.sectionCard} aria-labelledby="detail-meaning-title">
      <div className={styles.sectionTitleRow}>
        <div>
          <span className="eyebrow">{t("word.meaningEyebrow")}</span>
          <h2 id="detail-meaning-title">{t("word.meaningTitle")}</h2>
        </div>
        <span className={`${styles.saveState} ${saving ? styles.saving : ""}`} role="status" aria-live="polite">
          {status}
        </span>
      </div>
      {meanings.length ? (
        meanings.map((meaning) => {
          const included = current.selected.has(meaning.id);
          const synonyms = senseSynonyms(meaning);
          return (
            <article key={meaning.id} className={styles.meaningItem}>
              <div className={styles.meaningCopy}>
                <small>
                  {[
                    meaning.part_of_speech || t("word.meaningFallbackLabel"),
                    meaning.context_recommended ? t("word.bestContext") : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
                <div className={styles.meaningHead}>
                  <strong lang={isEnglishDefinition(meaning.source_name) ? "en" : undefined}>
                    {meaning.meaning_text}
                  </strong>
                  <EnglishDefinitionTag source={meaning.source_name} />
                  {current.primary === meaning.id ? (
                    <span className={styles.primaryBadge}>{t("word.primary")}</span>
                  ) : null}
                </div>
                {meaning.definition_text ? <p>{meaning.definition_text}</p> : null}
                {synonyms.length ? <SynonymChips synonyms={synonyms} /> : null}
                {meaning.example_sentence ? <p>{`“${meaning.example_sentence}”`}</p> : null}
                {meaning.example_translation ? <p>{meaning.example_translation}</p> : null}
              </div>
              <div className={styles.meaningControls}>
                <label className={styles.choice}>
                  <input
                    type="checkbox"
                    checked={included}
                    disabled={saving}
                    aria-label={t("word.includeMeaningA11y", { meaning: meaning.meaning_text })}
                    onChange={(event) => toggle(meaning.id, event.currentTarget.checked)}
                  />
                  <span>{included ? t("word.included") : t("word.include")}</span>
                </label>
                {multiple ? (
                  <label className={styles.choice}>
                    <input
                      type="radio"
                      name="primary-meaning"
                      checked={current.primary === meaning.id}
                      disabled={saving}
                      aria-label={t("word.makePrimaryA11y", { meaning: meaning.meaning_text })}
                      onChange={() => choosePrimary(meaning.id)}
                    />
                    <span>{t("word.primary")}</span>
                  </label>
                ) : null}
              </div>
            </article>
          );
        })
      ) : (
        <p className="muted">
          {String(detail.enrichment?.status ?? "").startsWith("FAILED")
            ? t("word.noMeaningFailed")
            : t("word.noMeaningPending")}
        </p>
      )}
      <WiktionaryCredit sources={meanings.map((meaning) => meaning.source_name)} />
    </section>
  );
}

function ContextCard({ detail }: { detail: VocabularyDetail }) {
  const i18n = useI18n();
  const { t } = i18n;
  return (
    <section className={styles.sectionCard} aria-labelledby="detail-context-title">
      <div className={styles.sectionTitleRow}>
        <div>
          <span className="eyebrow">{t("word.contextEyebrow")}</span>
          <h2 id="detail-context-title">{t("word.contextTitle")}</h2>
        </div>
      </div>
      {detail.contexts.length ? (
        detail.contexts.map((context) => (
          <article key={context.id} className={styles.contextCard}>
            <p>
              <MarkedSentence
                text={context.context_sentence || context.captured_text || ""}
                term={context.captured_text || detail.item.display_text}
              />
            </p>
            <small>
              {[context.page_title, context.captured_at ? i18n.formatDate(context.captured_at) : ""]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </article>
        ))
      ) : (
        <p className="muted">{t("word.noContext")}</p>
      )}
    </section>
  );
}

function MemoryCard({ detail }: { detail: VocabularyDetail }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { api } = usePlatform();
  const run = useDetailMutation(detail.id);
  const [saving, setSaving] = useState(false);
  const tags = detail.tags;
  const preview = detail.custom_meaning || detail.personal_note || "";
  const hasMemory = Boolean(preview || tags.length);
  const summary = hasMemory
    ? preview || i18n.plural("word.memorySavedTags", tags.length, { count: tags.length })
    : t("word.memoryEmptyCopy");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const field = (name: string) => String(data.get(name) ?? "");
    setSaving(true);
    await run(
      () =>
        updateVocabulary(api, detail.id, detail.version, {
          custom_meaning: field("custom_meaning"),
          personal_note: field("personal_note"),
          tags: parseTags(field("tags")),
        }),
      t("word.memorySaved"),
    );
    setSaving(false);
  }

  return (
    <details className={styles.disclosure}>
      <summary>
        <span className={styles.summaryCopy}>
          <span className="eyebrow">{t("word.memoryEyebrow")}</span>
          <strong>{hasMemory ? t("word.memoryConnection") : t("word.memoryMakePersonal")}</strong>
          <small>{summary}</small>
          {tags.length ? (
            <span className={styles.tagPreview}>
              {tags.slice(0, 3).map((tag) => (
                <span key={tag} className={styles.tagChip}>
                  {tag}
                </span>
              ))}
            </span>
          ) : null}
        </span>
        <span className={styles.summaryAction}>{hasMemory ? t("word.memoryEdit") : t("word.memoryAdd")}</span>
      </summary>
      <div className={styles.disclosureBody}>
        <form key={detail.version} className={styles.form} onSubmit={(event) => void submit(event)}>
          <label>
            {t("word.personalMeaning")}
            <textarea
              name="custom_meaning"
              rows={3}
              maxLength={8192}
              defaultValue={detail.custom_meaning ?? ""}
              placeholder={t("word.personalMeaningPlaceholder")}
            />
          </label>
          <label>
            {t("word.personalNote")}
            <textarea
              name="personal_note"
              rows={4}
              maxLength={8192}
              defaultValue={detail.personal_note ?? ""}
              placeholder={t("word.personalNotePlaceholder")}
            />
          </label>
          <label>
            {t("word.tags")}
            <input
              name="tags"
              type="text"
              maxLength={800}
              defaultValue={tags.join(", ")}
              placeholder={t("word.tagsPlaceholder")}
            />
          </label>
          <div className={styles.sectionActions}>
            <Button type="submit" variant="primary" busyLabel={saving ? t("common.saving") : null}>
              {t("word.saveMemory")}
            </Button>
          </div>
        </form>
      </div>
    </details>
  );
}

function DictionaryCard({ detail }: { detail: VocabularyDetail }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { api } = usePlatform();
  const run = useDetailMutation(detail.id);
  const [retrying, setRetrying] = useState(false);
  const status = String(detail.enrichment?.status || "PENDING");
  const ready = status === "READY" || status === "PARTIAL";
  const failed = status.startsWith("FAILED");

  async function retry() {
    setRetrying(true);
    await run(() => retryEnrichment(api, detail.id), t("enrichment.queued"));
    setRetrying(false);
  }

  return (
    <details className={styles.disclosure} open={!ready ? true : undefined}>
      <summary>
        <span className={styles.summaryCopy}>
          <span className="eyebrow">{t("word.dictionaryEyebrow")}</span>
          <strong>{ready ? t("word.dictionaryInfo") : t("word.dictionaryNeedsAttention")}</strong>
          <small>{t("word.dictionaryCopy")}</small>
        </span>
        {ready ? (
          <Icon name="chevron-down" size="sm" />
        ) : (
          <span className={`${styles.badge} ${styles.badgePending}`}>{t("word.needsAttention")}</span>
        )}
      </summary>
      <div className={styles.disclosureBody}>
        <div className={styles.enrichment}>
          <strong>{statusLabel(i18n, status)}</strong>
          <p>{ready ? t("enrichment.readyCopy") : failed ? t("enrichment.failedCopy") : t("enrichment.pendingCopy")}</p>
          {failed ? (
            <div>
              <Button variant="secondary" disabled={retrying} onClick={() => void retry()}>
                {t("enrichment.retry")}
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </details>
  );
}
