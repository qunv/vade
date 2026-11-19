import { useEffect, useState, type FormEvent } from "react";
import { localizeIPAValue } from "../../../core/ipa/map";
import { rankSpeakingPrompts } from "../../../core/ipa/speaking";
import { practiceEvent, type MistakeSummary } from "../../../core/learning/signals";
import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { useI18n } from "../../i18n";
import styles from "../Ipa.module.css";
import type { AudioControls } from "./audio";
import { useRecordPractice } from "./data";

type Step = "plan" | "speak" | "check" | "done";
type Check = "target" | "example" | "flow";
type Answer = "yes" | "notyet";
type Checks = Partial<Record<Check, Answer>>;

const SPEAK_SECONDS = 45;
const MODEL_RATE = 0.92;
const STEPS: readonly Exclude<Step, "done">[] = ["plan", "speak", "check"];
const RUBRIC: readonly { name: Check; label: string }[] = [
  { name: "target", label: "speaking.checkTarget" },
  { name: "example", label: "speaking.checkExample" },
  { name: "flow", label: "speaking.checkFlow" },
];

const stepIndex = (step: Step) => (step === "plan" ? 0 : step === "speak" ? 1 : 2);

function formatTimer(seconds: number) {
  const value = Math.max(0, seconds);
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
}

/**
 * Guided speaking: plan, a 45 s timed attempt, then a rubric self-check. No microphone, recording
 * or transcript: the learner judges the attempt, and only a practice event is recorded.
 */
export function SpeakingPractice({
  speaking,
  grammar,
  words,
  audio,
}: {
  speaking: readonly MistakeSummary[];
  grammar: readonly MistakeSummary[];
  words: readonly string[];
  audio: AudioControls;
}) {
  const { t, locale } = useI18n();
  const record = useRecordPractice();
  const [deck] = useState(() => rankSpeakingPrompts(speaking, grammar));
  const [index, setIndex] = useState(0);
  const [step, setStep] = useState<Step>("plan");
  const [secondsLeft, setSecondsLeft] = useState(SPEAK_SECONDS);
  const [checks, setChecks] = useState<Checks>({});
  const [missing, setMissing] = useState(false);
  const [gaps, setGaps] = useState<readonly Check[]>([]);
  const item = deck[index % deck.length];

  // The countdown only exists while speaking; leaving the step or unmounting clears the interval.
  const counting = step === "speak" && secondsLeft > 0;
  useEffect(() => {
    if (!counting) return;
    const id = setInterval(() => setSecondsLeft((current) => Math.max(0, current - 1)), 1000);
    return () => clearInterval(id);
  }, [counting]);

  if (!item) return null;
  const question = localizeIPAValue(item.question, locale);
  const cues = item.cues.map((cue) => localizeIPAValue(cue, locale));
  const allClear = gaps.length === 0;

  const reset = (next: number) => {
    setIndex(next);
    setStep("plan");
    setSecondsLeft(SPEAK_SECONDS);
    setChecks({});
    setMissing(false);
    setGaps([]);
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const [target, example, flow] = [checks.target, checks.example, checks.flow];
    if (!target || !example || !flow) {
      setMissing(true);
      return;
    }
    const missed = RUBRIC.map((rule) => rule.name).filter((name) => checks[name] !== "yes");
    setGaps(missed);
    setStep("done");
    record(
      practiceEvent({
        domain: "SPEAKING",
        activity: "GUIDED_SPEAKING_SELF_CHECK",
        targetKey: `speak:${item.id}`,
        contrastKey: item.grammarTarget,
        correct: missed.length === 0,
        metadata: {
          prompt_id: item.id,
          used_target: target === "yes",
          used_example: example === "yes",
          kept_flow: flow === "yes",
        },
      }),
    );
  };

  return (
    <section className={styles.speaking} aria-labelledby="speaking-title">
      <header className={styles.sectionHead}>
        <div>
          <span className="eyebrow">{t("speaking.eyebrow")}</span>
          <h2 id="speaking-title">{t("speaking.title")}</h2>
          <p>{t("speaking.description")}</p>
        </div>
        <span className={styles.pill}>
          <Icon name="info" size="sm" />
          {t("speaking.privacy")}
        </span>
      </header>
      <ol className={styles.progress} aria-label={t("speaking.progressA11y")}>
        {STEPS.map((name, position) => (
          <li
            key={name}
            className={stepIndex(step) >= position ? styles.stepActive : ""}
            aria-current={stepIndex(step) === position ? "step" : undefined}
          >
            <i>{position + 1}</i>
            {t(`speaking.step.${name}`)}
          </li>
        ))}
      </ol>
      <article className={styles.speakingCard}>
        {step === "plan" ? (
          <div className={styles.plan}>
            <div className={styles.speakPrompt}>
              <span className="eyebrow">{t("speaking.prompt")}</span>
              <h3>{question}</h3>
              <div className={styles.grammarCue}>
                <span>{t("speaking.targetGrammar")}</span>
                <strong>{item.grammarCue}</strong>
              </div>
            </div>
            <div className={styles.cues}>
              <span>{t("speaking.ideaCues")}</span>
              <ul>
                {cues.map((cue) => (
                  <li key={cue}>{cue}</li>
                ))}
              </ul>
            </div>
            {words.length ? (
              <div className={styles.vocab}>
                <span>{t("speaking.optionalWords")}</span>
                {words.map((word) => (
                  <strong key={word}>{word}</strong>
                ))}
              </div>
            ) : null}
            <details className={styles.model}>
              <summary>{t("speaking.needModel")}</summary>
              <div>
                <p>{item.model}</p>
                <Button
                  variant="secondary"
                  onClick={() => audio.play(item.model, { rate: MODEL_RATE, playing: t("speaking.modelPlaying") })}
                >
                  <Icon name="volume" />
                  {t("speaking.hearModel")}
                </Button>
              </div>
            </details>
            <Button
              variant="primary"
              className={styles.startButton}
              onClick={() => {
                setSecondsLeft(SPEAK_SECONDS);
                setStep("speak");
              }}
            >
              {t("speaking.start")}
            </Button>
          </div>
        ) : null}
        {step === "speak" ? (
          <div className={styles.live}>
            <div className={styles.liveHead}>
              <div>
                <span className="eyebrow">{t("speaking.speakNow")}</span>
                <h3>{question}</h3>
              </div>
              <strong
                role="timer"
                aria-label={t("speaking.timeRemaining")}
                className={`${styles.timer} ${secondsLeft === 0 ? styles.timerElapsed : ""}`}
              >
                {formatTimer(secondsLeft)}
              </strong>
            </div>
            <p>{t("speaking.liveCopy")}</p>
            <div className={styles.cueStrip}>
              {cues.map((cue) => (
                <span key={cue}>{cue}</span>
              ))}
            </div>
            <Button variant="primary" className={styles.finishedButton} onClick={() => setStep("check")}>
              {t("speaking.finished")}
            </Button>
          </div>
        ) : null}
        {step === "check" ? (
          <form className={styles.checkForm} onSubmit={submit} noValidate>
            <div>
              <span className="eyebrow">{t("speaking.selfCheck")}</span>
              <h3>{t("speaking.selfCheckTitle")}</h3>
              <p>{t("speaking.selfCheckCopy")}</p>
            </div>
            {RUBRIC.map((rule) => (
              <fieldset key={rule.name} className={styles.rubric}>
                <legend>{t(rule.label)}</legend>
                {(["yes", "notyet"] as const).map((value) => (
                  <label key={value}>
                    <input
                      type="radio"
                      name={rule.name}
                      value={value}
                      checked={checks[rule.name] === value}
                      onChange={() => setChecks((current) => ({ ...current, [rule.name]: value }))}
                    />
                    <span>{t(value === "yes" ? "speaking.yes" : "speaking.notYet")}</span>
                  </label>
                ))}
              </fieldset>
            ))}
            {missing ? (
              <div className={styles.checkError} role="alert">
                {t("speaking.answerAll")}
              </div>
            ) : null}
            <Button variant="primary" type="submit">
              {t("speaking.finishCheck")}
            </Button>
          </form>
        ) : null}
        {step === "done" ? (
          <div className={styles.done}>
            <span className="eyebrow">{t("speaking.completed")}</span>
            <h3>{allClear ? t("speaking.clearTitle") : t("speaking.retryTitle")}</h3>
            <p>{allClear ? t("speaking.clearCopy") : t("speaking.retryCopy")}</p>
            {gaps.length ? (
              <ul>
                {gaps.map((gap) => (
                  <li key={gap}>{t(`speaking.gap.${gap}`)}</li>
                ))}
              </ul>
            ) : null}
            <div className={styles.doneActions}>
              <Button variant="secondary" onClick={() => reset(index)}>
                {t("speaking.repeatPrompt")}
              </Button>
              <Button variant="primary" onClick={() => reset((index + 1) % deck.length)}>
                {t("speaking.nextPrompt")}
              </Button>
            </div>
            <small>{t("speaking.storageNote")}</small>
          </div>
        ) : null}
      </article>
    </section>
  );
}
