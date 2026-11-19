import { useEffect, useState, type FormEvent } from "react";
import { recordPracticeEvent, type VocabularyDetail } from "../../../core/api/library";
import type { LearningPreferences } from "../../../core/api/vade";
import { speakText } from "../../../core/ipa/pronunciation";
import { practiceEvent, type PracticeEventInput } from "../../../core/learning/signals";
import { primaryPracticeMeaning } from "../../../core/library/vocabulary";
import { buildCloze, checkPracticeAnswer } from "../../../core/practice/practice";
import { sentenceUseEvidence, type SentenceUseEvidence } from "../../../core/practice/production";
import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { useI18n } from "../../i18n";
import { usePlatform } from "../../PlatformContext";
import styles from "../Detail.module.css";

type Mode = "productive" | "sentence" | "cloze" | "listening" | "typing";

interface StageProps {
  readonly detail: VocabularyDetail;
  readonly word: string;
  readonly meaning: string;
  readonly context: string;
  readonly preferences: LearningPreferences;
  readonly record: (input: Omit<PracticeEventInput, "metadata">) => void;
}

/** Unscored practice: only records practice events, never touches the review endpoints. */
export function PracticeTab({ detail, preferences }: { detail: VocabularyDetail; preferences: LearningPreferences }) {
  const { t } = useI18n();
  const { api } = usePlatform();
  const [mode, setMode] = useState<Mode | null>(null);
  const word = detail.item.display_text ?? "";
  const meaning = primaryPracticeMeaning(detail);
  const context = detail.contexts.find((entry) => entry.context_sentence)?.context_sentence ?? "";

  const available: [Mode, string][] = [];
  if (preferences.productive_recall_enabled !== false && meaning)
    available.push(["productive", t("practice.modeProductive")]);
  if (word) available.push(["sentence", t("practice.modeSentence")]);
  if (preferences.cloze_practice_enabled !== false && context) available.push(["cloze", t("practice.modeCloze")]);
  if (preferences.listening_practice_enabled !== false && word)
    available.push(["listening", t("practice.modeListening")]);
  if (preferences.typing_practice_enabled === true && word) available.push(["typing", t("practice.modeTyping")]);

  const record: StageProps["record"] = (input) => {
    void recordPracticeEvent(
      api,
      practiceEvent({ ...input, metadata: { vocabulary_id: String(detail.id || "") } }),
    ).catch(() => {});
  };
  const stage: StageProps = { detail, word, meaning, context, preferences, record };

  return (
    <section className={styles.practiceCard}>
      <div className={styles.sectionTitleRow}>
        <div>
          <span className="eyebrow">{t("practice.eyebrow")}</span>
          <h2>{t("practice.title")}</h2>
        </div>
        <span className={styles.practiceSafe}>{t("practice.unscored")}</span>
      </div>
      <p className="muted">{t("practice.sectionCopy")}</p>
      {available.length ? (
        <>
          <div className={styles.modes}>
            {available.map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`${styles.mode} ${mode === key ? styles.modeActive : ""}`}
                aria-pressed={mode === key}
                onClick={() => setMode(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className={styles.stage}>
            {mode === null ? <span className="muted">{t("practice.chooseMode")}</span> : null}
            {mode === "productive" ? <Productive key={mode} {...stage} /> : null}
            {mode === "sentence" ? <Sentence key={mode} {...stage} /> : null}
            {mode === "cloze" ? <Cloze key={mode} {...stage} /> : null}
            {mode === "listening" ? <Listening key={mode} {...stage} /> : null}
            {mode === "typing" ? <Typing key={mode} {...stage} /> : null}
          </div>
        </>
      ) : (
        <div className={`${styles.stage} muted`}>{t("practice.noneEnabled")}</div>
      )}
    </section>
  );
}

function Productive({ word, meaning, record }: StageProps) {
  const { t } = useI18n();
  const [revealed, setRevealed] = useState(false);
  const [result, setResult] = useState<boolean | null>(null);
  const answer = (remembered: boolean) => {
    if (result !== null) return;
    setResult(remembered);
    record({
      domain: "VOCABULARY",
      activity: "PRODUCTIVE_RECALL_SELF_CHECK",
      targetKey: `recall:${word.trim().toLocaleLowerCase()}`,
      correct: remembered,
    });
  };
  return (
    <>
      <span className="eyebrow">{t("practice.recallEnglish")}</span>
      <strong className={styles.prompt}>{meaning}</strong>
      <Button variant="primary" disabled={revealed} onClick={() => setRevealed(true)}>
        {t("practice.revealEnglish")}
      </Button>
      {revealed ? (
        <div className={styles.answer}>
          <strong>{word}</strong>
          <p>{t("practice.recallSelfCheckCopy")}</p>
          <div className={styles.selfCheck}>
            <Button disabled={result !== null} onClick={() => answer(false)}>
              {t("practice.recallMissed")}
            </Button>
            <Button variant="primary" disabled={result !== null} onClick={() => answer(true)}>
              {t("practice.recallRemembered")}
            </Button>
          </div>
          <small className={styles.signalStatus} role="status" aria-live="polite">
            {result === null ? "" : result ? t("practice.recallRecordedClear") : t("practice.recallRecordedMiss")}
          </small>
        </div>
      ) : null}
    </>
  );
}

function Sentence({ word, record }: StageProps) {
  const { t } = useI18n();
  const [evidence, setEvidence] = useState<SentenceUseEvidence | null>(null);
  const [result, setResult] = useState<boolean | null>(null);
  const ready = evidence !== null && evidence.containsTarget && evidence.enoughContext;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get("sentence") ?? "");
    setEvidence(sentenceUseEvidence(text, word.trim()));
    setResult(null);
  };
  const answer = (clear: boolean) => {
    if (result !== null) return;
    setResult(clear);
    record({
      domain: "WRITING",
      activity: "VOCAB_SENTENCE_SELF_CHECK",
      targetKey: `word:${word.trim().toLocaleLowerCase()}`,
      correct: clear,
    });
  };
  return (
    <>
      <span className="eyebrow">{t("practice.useWordEyebrow")}</span>
      <strong className={styles.prompt}>{t("practice.useWordPrompt", { word })}</strong>
      <p className="muted">{t("practice.useWordCopy")}</p>
      <form className={styles.sentenceForm} onSubmit={submit}>
        <label htmlFor="sentence-use-answer">{t("practice.yourSentence")}</label>
        <textarea id="sentence-use-answer" name="sentence" rows={3} autoComplete="off" spellCheck={false} />
        <Button type="submit" variant="primary">
          {t("practice.checkUse")}
        </Button>
      </form>
      {evidence ? (
        <div className={`${styles.sentenceResult} ${ready ? styles.sentenceReady : styles.sentenceNeedsWork}`}>
          <strong>{ready ? t("practice.useEvidenceReady") : t("practice.useNeedsWork")}</strong>
          <ul>
            <li className={evidence.containsTarget ? styles.met : styles.missing}>
              {evidence.containsTarget ? "✓" : "•"} {t("practice.useTargetCheck", { word })}
            </li>
            <li className={evidence.enoughContext ? styles.met : styles.missing}>
              {evidence.enoughContext ? "✓" : "•"} {t("practice.useContextCheck")}
            </li>
          </ul>
          {ready ? (
            <>
              <p>{t("practice.useSelfCheckCopy")}</p>
              <div className={styles.selfCheck}>
                <Button disabled={result !== null} onClick={() => answer(false)}>
                  {t("practice.useNeedRetry")}
                </Button>
                <Button variant="primary" disabled={result !== null} onClick={() => answer(true)}>
                  {t("practice.useFeelsClear")}
                </Button>
              </div>
              <small className={styles.signalStatus} role="status" aria-live="polite">
                {result === null ? "" : result ? t("practice.useRecordedClear") : t("practice.useRecordedRetry")}
              </small>
            </>
          ) : (
            <p>{t("practice.useEditCopy")}</p>
          )}
        </div>
      ) : null}
    </>
  );
}

function Cloze({ word, context }: StageProps) {
  const { t } = useI18n();
  const [revealed, setRevealed] = useState(false);
  return (
    <>
      <span className="eyebrow">{t("practice.fillBlank")}</span>
      <strong className={`${styles.prompt} ${styles.contextPrompt}`}>{buildCloze(context, word)}</strong>
      <Button variant="primary" onClick={() => setRevealed(true)}>
        {t("practice.revealWord")}
      </Button>
      {revealed ? <div className={styles.answer}>{word}</div> : null}
    </>
  );
}

function Listening({ detail, word, meaning, preferences }: StageProps) {
  const { t } = useI18n();
  const [revealed, setRevealed] = useState(false);
  const language = detail.item.language;
  const locale = preferences.preferred_pronunciation_locale;
  useEffect(() => {
    speakText(word, language, locale);
  }, [word, language, locale]);
  return (
    <>
      <span className="eyebrow">{t("practice.listenFirst")}</span>
      <p className="muted">{t("practice.listenCopy")}</p>
      <div className={styles.actions}>
        <Button variant="primary" onClick={() => speakText(word, language, locale)}>
          <Icon name="volume" size="sm" />
          <span>{t("practice.play")}</span>
        </Button>
        <Button onClick={() => setRevealed(true)}>{t("practice.reveal")}</Button>
      </div>
      {revealed ? (
        <div className={styles.answer}>
          <strong>{word}</strong>
          <span>{meaning}</span>
        </div>
      ) : null}
    </>
  );
}

function Typing({ word, meaning, record }: StageProps) {
  const { t } = useI18n();
  const [value, setValue] = useState("");
  const [correct, setCorrect] = useState<boolean | null>(null);
  const check = () => {
    const ok = checkPracticeAnswer(value, word);
    setCorrect(ok);
    record({
      domain: "VOCABULARY",
      activity: "TYPING_RECALL",
      targetKey: `recall:${word.trim().toLocaleLowerCase()}`,
      correct: ok,
    });
  };
  return (
    <>
      <span className="eyebrow">{t("practice.typeEnglish")}</span>
      <strong className={styles.prompt}>{meaning || t("practice.recallSaved")}</strong>
      <div className={styles.typing}>
        <input
          type="text"
          value={value}
          autoComplete="off"
          spellCheck={false}
          aria-label={t("practice.typeEnglish")}
          placeholder={t("practice.typePlaceholder")}
          onChange={(event) => setValue(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              check();
            }
          }}
        />
        <Button variant="primary" onClick={check}>
          {t("practice.check")}
        </Button>
      </div>
      {correct !== null ? (
        <div className={`${styles.answer} ${correct ? styles.correct : styles.incorrect}`} role="status">
          {correct ? t("practice.correct", { answer: word }) : t("practice.tryAgain", { answer: word })}
        </div>
      ) : null}
    </>
  );
}
