import { Fragment, useState, type FormEvent } from "react";
import {
  DICTATION_DRILLS,
  MINIMAL_PAIR_DRILLS,
  SHADOWING_DRILLS,
  compareDictation,
  type DictationDrill,
  type MinimalPairDrill,
  type ShadowingDrill,
} from "../../../core/ipa/listening";
import { localizeIPAValue } from "../../../core/ipa/map";
import { practiceEvent, rankByMistakes, type MistakeSummary } from "../../../core/learning/signals";
import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { useI18n } from "../../i18n";
import styles from "../Ipa.module.css";
import type { AudioControls } from "./audio";
import { useRecordPractice } from "./data";

type Mode = "pairs" | "dictation" | "shadow";
const MODES: readonly { key: Mode; label: string }[] = [
  { key: "pairs", label: "listening.minimalPairs" },
  { key: "dictation", label: "listening.dictation" },
  { key: "shadow", label: "listening.shadowing" },
];
const SLOW_RATE = 0.78;

type Score = { correct: number; answered: number };

/** Listening lab: minimal pairs, dictation and shadowing. Drills are ranked by LISTENING mistakes. */
export function ListeningLab({ mistakes, audio }: { mistakes: readonly MistakeSummary[]; audio: AudioControls }) {
  const { t } = useI18n();
  const [mode, setMode] = useState<Mode>("pairs");
  const [score, setScore] = useState<Score>({ correct: 0, answered: 0 });
  const scored = (correct: boolean) =>
    setScore((current) => ({ correct: current.correct + (correct ? 1 : 0), answered: current.answered + 1 }));
  return (
    <section className={styles.lab} aria-labelledby="listening-title">
      <header className={styles.sectionHead}>
        <div>
          <span className="eyebrow">{t("listening.eyebrow")}</span>
          <h2 id="listening-title">{t("listening.title")}</h2>
          <p>{t("listening.description")}</p>
        </div>
        <span className={styles.pill}>
          <Icon name="volume" size="sm" />
          {t("listening.voice", { locale: audio.locale })}
        </span>
      </header>
      <div className={styles.labModes} role="tablist" aria-label={t("listening.modeA11y")}>
        {MODES.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            className={`${styles.chip} ${mode === item.key ? styles.chipActive : ""}`}
            aria-selected={mode === item.key}
            onClick={() => setMode(item.key)}
          >
            {t(item.label)}
          </button>
        ))}
      </div>
      {mode === "dictation" ? (
        <DictationStage key="dictation" mistakes={mistakes} audio={audio} score={score} onScored={scored} />
      ) : mode === "shadow" ? (
        <ShadowStage key="shadow" audio={audio} />
      ) : (
        <PairStage key="pairs" mistakes={mistakes} audio={audio} score={score} onScored={scored} />
      )}
    </section>
  );
}

function Meta({ index, total, score }: { index: number; total: number; score: Score }) {
  const { t } = useI18n();
  return (
    <div className={styles.practiceMeta}>
      <span>{t("listening.question", { current: index + 1, total })}</span>
      <span>{t("listening.session", score)}</span>
    </div>
  );
}

interface StageProps {
  mistakes: readonly MistakeSummary[];
  audio: AudioControls;
  score: Score;
  onScored: (correct: boolean) => void;
}

function PairStage({ mistakes, audio, score, onScored }: StageProps) {
  const [deck] = useState(() => rankByMistakes(MINIMAL_PAIR_DRILLS, mistakes, (item) => `pair:${item.id}`));
  const [index, setIndex] = useState(0);
  const item = deck[index % deck.length];
  if (!item) return null;
  return (
    <PairCard
      key={index}
      item={item}
      index={index}
      total={deck.length}
      audio={audio}
      score={score}
      onScored={onScored}
      onNext={() => setIndex((index + 1) % deck.length)}
    />
  );
}

function PairCard({
  item,
  index,
  total,
  audio,
  score,
  onScored,
  onNext,
}: {
  item: MinimalPairDrill;
  index: number;
  total: number;
  audio: AudioControls;
  score: Score;
  onScored: (correct: boolean) => void;
  onNext: () => void;
}) {
  const { t, locale } = useI18n();
  const record = useRecordPractice();
  const [selected, setSelected] = useState("");
  const [answered, setAnswered] = useState(false);
  const focus = localizeIPAValue(item.focus, locale);
  const answer = (value: string) => {
    if (answered) return;
    const correct = value === item.answer;
    setSelected(value);
    setAnswered(true);
    onScored(correct);
    record(
      practiceEvent({
        domain: "LISTENING",
        activity: "MINIMAL_PAIR",
        targetKey: `pair:${item.id}`,
        correct,
        metadata: { drill_id: item.id },
      }),
    );
  };
  const right = selected === item.answer;
  return (
    <article className={styles.card}>
      <Meta index={index} total={total} score={score} />
      <div className={styles.prompt}>
        <span className="eyebrow">{t("listening.hearContrast")}</span>
        <h3>{t("listening.whichWord")}</h3>
        <p>{focus}</p>
        <Button
          variant="primary"
          className={styles.labPlay}
          onClick={() => audio.play(item.answer, { playing: t("listening.playing") })}
        >
          <Icon name="volume" />
          {t("listening.play")}
        </Button>
      </div>
      <div className={styles.pairChoices}>
        {[item.left, item.right].map((choice) => {
          const isRight = answered && choice.word === item.answer;
          const isWrong = answered && selected === choice.word && choice.word !== item.answer;
          const state = isRight
            ? styles.choiceCorrect
            : isWrong
              ? styles.choiceIncorrect
              : answered
                ? styles.choiceDimmed
                : "";
          return (
            <button
              key={choice.word}
              type="button"
              className={`${styles.labChoice} ${state}`}
              disabled={answered}
              onClick={() => answer(choice.word)}
            >
              <strong>{`${choice.word} ${choice.ipa}`}</strong>
              {isRight ? (
                <small>{t("listening.correct")}</small>
              ) : isWrong ? (
                <small>{t("listening.notQuite")}</small>
              ) : null}
            </button>
          );
        })}
      </div>
      {answered ? (
        <div
          className={`${styles.feedback} ${right ? styles.feedbackCorrect : styles.feedbackIncorrect}`}
          role="status"
        >
          <span>{right ? t("listening.correct") : t("listening.notQuite")}</span>
          <strong>{`${item.answer} ${item.answer === item.left.word ? item.left.ipa : item.right.ipa}`}</strong>
          <p>{focus}</p>
          <Button variant="primary" onClick={onNext}>
            {t("listening.next")}
          </Button>
        </div>
      ) : null}
    </article>
  );
}

function DictationStage({ mistakes, audio, score, onScored }: StageProps) {
  const [deck] = useState(() => rankByMistakes(DICTATION_DRILLS, mistakes, (item) => `dictation:${item.skill}`));
  const [index, setIndex] = useState(0);
  const item = deck[index % deck.length];
  if (!item) return null;
  return (
    <DictationCard
      key={index}
      item={item}
      index={index}
      total={deck.length}
      audio={audio}
      score={score}
      onScored={onScored}
      onNext={() => setIndex((index + 1) % deck.length)}
    />
  );
}

function DictationCard({
  item,
  index,
  total,
  audio,
  score,
  onScored,
  onNext,
}: {
  item: DictationDrill;
  index: number;
  total: number;
  audio: AudioControls;
  score: Score;
  onScored: (correct: boolean) => void;
  onNext: () => void;
}) {
  const { t, locale } = useI18n();
  const record = useRecordPractice();
  const [text, setText] = useState("");
  const [checked, setChecked] = useState(false);
  const comparison = checked ? compareDictation(text, item.sentence) : null;
  const hint = localizeIPAValue(item.hint, locale);
  const check = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (checked) return;
    const result = compareDictation(text, item.sentence);
    setChecked(true);
    onScored(result.correct);
    record(
      practiceEvent({
        domain: "LISTENING",
        activity: "DICTATION",
        targetKey: `dictation:${item.skill}`,
        correct: result.correct,
        metadata: { drill_id: item.id },
      }),
    );
  };
  return (
    <article className={styles.card}>
      <Meta index={index} total={total} score={score} />
      <div className={styles.prompt}>
        <span className="eyebrow">{t("listening.dictation")}</span>
        <h3>{t("listening.typeWhatYouHear")}</h3>
        <p>{hint}</p>
        <Button
          variant="primary"
          className={styles.labPlay}
          onClick={() => audio.play(item.sentence, { playing: t("listening.playing") })}
        >
          <Icon name="volume" />
          {t("listening.playSentence")}
        </Button>
      </div>
      <form className={styles.dictationForm} onSubmit={check}>
        <label htmlFor="dictation-answer">{t("listening.yourSentence")}</label>
        <textarea
          id="dictation-answer"
          rows={3}
          autoComplete="off"
          spellCheck={false}
          value={text}
          disabled={checked}
          onChange={(event) => setText(event.target.value)}
        />
        {checked ? null : (
          <Button variant="primary" type="submit">
            {t("listening.checkDictation")}
          </Button>
        )}
      </form>
      {comparison ? (
        <div
          className={`${styles.feedback} ${comparison.correct ? styles.feedbackCorrect : styles.feedbackIncorrect}`}
          role="status"
        >
          <span>{comparison.correct ? t("listening.correct") : t("listening.notQuite")}</span>
          <strong>{item.sentence}</strong>
          {comparison.correct ? (
            <p>{t("listening.dictationExact")}</p>
          ) : (
            <>
              <div className={styles.tokenRow} role="group" aria-label={t("listening.dictationCompare")}>
                {comparison.tokens.map((token, position) => (
                  <span key={position} className={token.match ? styles.tokenMatch : styles.tokenMiss}>
                    {token.expected}
                  </span>
                ))}
              </div>
              <p>{hint}</p>
            </>
          )}
          <Button variant="primary" onClick={onNext}>
            {t("listening.next")}
          </Button>
        </div>
      ) : null}
    </article>
  );
}

function ShadowStage({ audio }: { audio: AudioControls }) {
  const [index, setIndex] = useState(0);
  const item = SHADOWING_DRILLS[index % SHADOWING_DRILLS.length];
  if (!item) return null;
  return (
    <ShadowCard key={index} item={item} audio={audio} onNext={() => setIndex((index + 1) % SHADOWING_DRILLS.length)} />
  );
}

function ShadowCard({ item, audio, onNext }: { item: ShadowingDrill; audio: AudioControls; onNext: () => void }) {
  const { t, locale } = useI18n();
  const record = useRecordPractice();
  const [step, setStep] = useState(0);
  const [self, setSelf] = useState<"" | "hard" | "clear">("");
  const focus = localizeIPAValue(item.focus, locale);
  const revealed = step >= 1;
  const repeated = step >= 2;
  const selfCheck = (value: "hard" | "clear") => {
    if (self) return;
    setSelf(value);
    record(
      practiceEvent({
        domain: "LISTENING",
        activity: "SHADOWING_SELF_CHECK",
        targetKey: `shadow:${item.id}`,
        correct: value === "clear",
        metadata: { drill_id: item.id },
      }),
    );
  };
  const heading =
    step === 0 ? t("listening.listenFirst") : step === 1 ? t("listening.copyRhythm") : t("listening.selfCheck");
  return (
    <article className={styles.card}>
      <div className={styles.practiceMeta}>
        <span>{t("listening.shadowStep", { current: Math.min(3, step + 1) })}</span>
        <span>{t("listening.unscored")}</span>
      </div>
      <div className={styles.prompt}>
        <span className="eyebrow">{t("listening.shadowing")}</span>
        <h3>{heading}</h3>
        <p>{focus}</p>
        <div className={styles.shadowActions}>
          <Button variant="primary" onClick={() => audio.play(item.sentence, { playing: t("listening.playing") })}>
            <Icon name="volume" />
            {t("listening.normalSpeed")}
          </Button>
          <Button
            variant="secondary"
            onClick={() => audio.play(item.sentence, { rate: SLOW_RATE, playing: t("listening.playing") })}
          >
            <Icon name="volume" />
            {t("listening.slowSpeed")}
          </Button>
        </div>
      </div>
      {revealed ? (
        <div className={styles.chunks} role="group" aria-label={t("listening.thoughtGroups")}>
          {item.chunks.map((chunk, position) => (
            <Fragment key={chunk}>
              {position > 0 ? <i aria-hidden="true">/</i> : null}
              <span>{chunk}</span>
            </Fragment>
          ))}
        </div>
      ) : (
        <Button variant="secondary" className={styles.selfStart} onClick={() => setStep(1)}>
          {t("listening.revealChunks")}
        </Button>
      )}
      {revealed && !repeated ? (
        <Button variant="primary" className={styles.selfStart} onClick={() => setStep(2)}>
          {t("listening.iRepeated")}
        </Button>
      ) : null}
      {repeated ? (
        <div className={styles.selfCheck} role="group" aria-label={t("listening.selfCheck")}>
          <p>{t("listening.selfCheckCopy")}</p>
          <div>
            <Button variant="secondary" onClick={() => selfCheck("hard")}>
              {t("listening.stillHard")}
            </Button>
            <Button variant="primary" onClick={() => selfCheck("clear")}>
              {t("listening.feltClear")}
            </Button>
          </div>
        </div>
      ) : null}
      {self ? (
        <div
          className={`${styles.feedback} ${self === "clear" ? styles.feedbackCorrect : styles.feedbackNeutral}`}
          role="status"
        >
          <strong>{self === "clear" ? t("listening.goodRepeat") : t("listening.keepContrast")}</strong>
          <p>{focus}</p>
          <Button variant="primary" onClick={onNext}>
            {t("listening.next")}
          </Button>
        </div>
      ) : null}
    </article>
  );
}
