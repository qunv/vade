import { useState } from "react";
import {
  IPA_LISTEN_PRACTICE,
  IPA_READ_PRACTICE,
  ipaSound,
  localizeIPAValue,
  type IpaListenChallenge,
  type IpaReadChallenge,
} from "../../../core/ipa/map";
import { practiceEvent, rankByMistakes, type MistakeSummary } from "../../../core/learning/signals";
import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { useI18n } from "../../i18n";
import styles from "../Ipa.module.css";
import type { AudioControls } from "./audio";
import { useRecordPractice } from "./data";

type Mode = "listen" | "read";

/** Listen & choose (ranked by pronunciation mistakes) and Read IPA. Unscored: only practice events are recorded. */
export function PracticeSection({ mistakes, audio }: { mistakes: readonly MistakeSummary[]; audio: AudioControls }) {
  const { t } = useI18n();
  const [mode, setMode] = useState<Mode>("listen");
  const modes: readonly { key: Mode; label: string }[] = [
    { key: "listen", label: t("ipa.listenChoose") },
    { key: "read", label: t("ipa.readIPA") },
  ];
  return (
    <>
      <div className={styles.practiceModes} role="tablist" aria-label={t("ipa.practiceModeA11y")}>
        {modes.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            className={`${styles.chip} ${mode === item.key ? styles.chipActive : ""}`}
            aria-selected={mode === item.key}
            onClick={() => setMode(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {/* Switching mode restarts the session, as in the extension. */}
      <PracticeSession key={mode} mode={mode} mistakes={mistakes} audio={audio} />
    </>
  );
}

function PracticeSession({
  mode,
  mistakes,
  audio,
}: {
  mode: Mode;
  mistakes: readonly MistakeSummary[];
  audio: AudioControls;
}) {
  const { t, locale } = useI18n();
  const record = useRecordPractice();
  const [listenDeck] = useState(() => rankByMistakes(IPA_LISTEN_PRACTICE, mistakes, (item) => item.answerId));
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState("");
  const [answered, setAnswered] = useState(false);
  const [score, setScore] = useState({ correct: 0, answered: 0 });
  const listen = mode === "listen";
  const total = listen ? listenDeck.length : IPA_READ_PRACTICE.length;
  const position = index >= total ? 0 : index;
  const challenge: IpaListenChallenge | IpaReadChallenge | undefined = listen
    ? listenDeck[position]
    : IPA_READ_PRACTICE[position];
  if (!challenge) return null;
  const answer = "answerId" in challenge ? challenge.answerId : challenge.answer;
  const choices = challenge.choices;

  const choose = (choice: string) => {
    if (answered) return;
    const correct = choice === answer;
    setSelected(choice);
    setAnswered(true);
    setScore((current) => ({ correct: current.correct + (correct ? 1 : 0), answered: current.answered + 1 }));
    if ("answerId" in challenge) {
      record(
        practiceEvent({
          domain: "PRONUNCIATION",
          activity: "LISTEN_CHOOSE",
          targetKey: challenge.answerId,
          contrastKey: challenge.contrastId || "",
          correct,
          metadata: { word: challenge.word },
        }),
      );
    }
  };
  const next = () => {
    setIndex((position + 1) % total);
    setAnswered(false);
    setSelected("");
  };
  const state = (value: string) => {
    if (!answered) return "";
    if (value === answer) return styles.choiceCorrect;
    if (value === selected) return styles.choiceIncorrect;
    return styles.choiceDimmed;
  };
  const right = selected === answer;
  const answerSound = "answerId" in challenge ? ipaSound(challenge.answerId) : null;

  return (
    <section className={styles.practice} aria-labelledby="ipa-practice-title">
      <header className={styles.sectionHead}>
        <div>
          <span className="eyebrow">{t("ipa.practiceEyebrow")}</span>
          <h2 id="ipa-practice-title">{t("ipa.practiceTitle")}</h2>
          <p>{t("ipa.practiceCopy")}</p>
        </div>
        <span className={styles.pill}>{t("ipa.sessionScore", score)}</span>
      </header>
      <article className={styles.challenge}>
        <div className={styles.challengeMeta}>
          <span>{t("ipa.questionOf", { current: position + 1, total })}</span>
          <small>{listen ? t("ipa.listenHint") : t("ipa.readHint")}</small>
        </div>
        {"answerId" in challenge ? (
          <div className={styles.challengePrompt}>
            <span className="eyebrow">{t("ipa.listenChoose")}</span>
            <h3>{t("ipa.whichSound")}</h3>
            <button type="button" className={styles.playButton} onClick={() => audio.play(challenge.word)}>
              <Icon name="volume" />
              <span>{answered ? t("ipa.listenAgain") : t("ipa.playWord")}</span>
            </button>
          </div>
        ) : (
          <div className={`${styles.challengePrompt} ${styles.readPrompt}`}>
            <span className="eyebrow">{t("ipa.readIPA")}</span>
            <h3>{t("ipa.whichWord")}</h3>
            <code>{challenge.prompt}</code>
          </div>
        )}
        <div className={`${styles.choiceGrid} ${listen ? "" : styles.wordChoiceGrid}`}>
          {choices.map((choice) => (
            <button
              key={choice}
              type="button"
              className={`${styles.choice} ${state(choice)}`}
              disabled={answered}
              onClick={() => choose(choice)}
            >
              <strong>{listen ? (ipaSound(choice)?.symbol ?? choice) : choice}</strong>
            </button>
          ))}
        </div>
        {answered ? (
          <div className={`${styles.result} ${right ? styles.resultCorrect : styles.resultIncorrect}`} role="status">
            <div>
              <span>{right ? t("ipa.correct") : t("ipa.notQuite")}</span>
              <strong>
                {"answerId" in challenge
                  ? `${challenge.word} ${challenge.ipa}`
                  : `${challenge.answer} ${challenge.prompt}`}
              </strong>
              <p>
                {"answerId" in challenge
                  ? answerSound
                    ? localizeIPAValue(answerSound.cue, locale)
                    : ""
                  : t("ipa.readResultCopy")}
              </p>
            </div>
            <div className={styles.resultActions}>
              <Button
                variant="secondary"
                onClick={() => audio.play("answerId" in challenge ? challenge.word : challenge.answer)}
              >
                <Icon name="volume" size="sm" />
                {t("ipa.listen")}
              </Button>
              <Button variant="primary" onClick={next}>
                {t("ipa.nextQuestion")}
                <span aria-hidden="true">→</span>
              </Button>
            </div>
          </div>
        ) : null}
      </article>
    </section>
  );
}
