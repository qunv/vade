import { useState } from "react";
import { Link } from "react-router";
import { recordPracticeEvent } from "../../../core/api/library";
import { grammarTopic, type GrammarTopic } from "../../../core/grammar/map";
import {
  grammarPracticeForTopic,
  localizeGrammarPractice,
  rankedGrammarPractice,
} from "../../../core/grammar/practice";
import { practiceEvent, type MistakeSummary } from "../../../core/learning/signals";
import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { useI18n } from "../../i18n";
import { usePlatform } from "../../PlatformContext";
import styles from "../Grammar.module.css";
import { grammarPath } from "./paths";
import { NoPractice, PracticeComplete } from "./PracticeStates";

/**
 * Multiple-choice grammar practice. Unscored: answers are practice events that
 * shape what is recommended next, never reviews. Scoped to the open topic, or
 * ranked by mistakes. The deck is fixed when the session starts.
 */
export function PracticeDeck({ topicId, mistakes }: { topicId: string; mistakes: readonly MistakeSummary[] }) {
  const { t, locale } = useI18n();
  const { api } = usePlatform();
  const scoped = topicId ? grammarTopic(topicId) : null;
  const [deck] = useState(() =>
    topicId ? grammarPracticeForTopic(topicId, mistakes) : rankedGrammarPractice(mistakes),
  );
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState("");
  const [answered, setAnswered] = useState(false);
  const [score, setScore] = useState({ correct: 0, total: 0 });
  const [complete, setComplete] = useState(false);
  const contextual = Boolean(topicId);

  if (contextual && complete) return <PracticeComplete topic={scoped} />;
  if (!deck.length) return <NoPractice topic={scoped} />;
  const item = deck[index >= deck.length ? 0 : index];
  if (!item) return <NoPractice topic={scoped} />;
  const topic: GrammarTopic | null = grammarTopic(item.topicId);
  const last = index >= deck.length - 1;
  const right = selected === item.answer;

  const answer = (choice: string) => {
    if (answered) return;
    const correct = choice === item.answer;
    setSelected(choice);
    setAnswered(true);
    setScore((current) => ({ correct: current.correct + (correct ? 1 : 0), total: current.total + 1 }));
    void recordPracticeEvent(
      api,
      practiceEvent({
        domain: "GRAMMAR",
        activity: "MULTIPLE_CHOICE",
        targetKey: item.topicId,
        contrastKey: item.contrastKey,
        correct,
        metadata: { exercise_id: item.id },
      }),
    ).catch(() => {});
  };
  const next = () => {
    if (contextual && last) setComplete(true);
    else setIndex((index + 1) % deck.length);
    setAnswered(false);
    setSelected("");
  };

  return (
    <section className={styles.practice} aria-labelledby="grammar-practice-title">
      {scoped ? (
        <Link className={styles.back} to={grammarPath({ topicId: scoped.id })}>
          <Icon name="arrow-left" size="sm" />
          {t("grammar.backLesson")}
        </Link>
      ) : null}
      <header className={styles.practiceHead}>
        <div>
          <span className="eyebrow">{scoped ? t("grammar.contextPracticeEyebrow") : t("grammar.practiceEyebrow")}</span>
          <h2 id="grammar-practice-title">
            {scoped ? t("grammar.contextPracticeTitle", { topic: scoped.title }) : t("grammar.practiceTitle")}
          </h2>
          <p>{scoped ? t("grammar.contextPracticeCopy") : t("grammar.adaptiveCopy")}</p>
        </div>
        {scoped ? null : (
          <Link className={`${styles.linkButton} ${styles.linkGhost}`} to="/mistakes">
            {t("grammar.openMistakes")}
          </Link>
        )}
      </header>
      <div className={styles.session}>
        <span>{t("grammar.practiceQuestion", { current: index + 1, total: deck.length })}</span>
        <span>{t("grammar.practiceScore", { correct: score.correct, answered: score.total })}</span>
      </div>
      <article className={styles.practiceCard}>
        <div className={styles.practiceContext}>
          <span>{topic?.title || item.topicId}</span>
          {item.contrastKey ? <small>{t("grammar.practiceContrast")}</small> : null}
        </div>
        <h3>{localizeGrammarPractice(item.prompt, locale)}</h3>
        <div className={styles.choices}>
          {item.choices.map((choice) => {
            const isRight = answered && choice === item.answer;
            const isWrong = answered && choice === selected && choice !== item.answer;
            const state = isRight
              ? styles.choiceCorrect
              : isWrong
                ? styles.choiceIncorrect
                : answered
                  ? styles.choiceDimmed
                  : "";
            return (
              <button
                key={choice}
                type="button"
                className={`${styles.choice} ${state}`}
                disabled={answered}
                onClick={() => answer(choice)}
              >
                {choice}
              </button>
            );
          })}
        </div>
        {answered ? (
          <div className={`${styles.feedback} ${right ? styles.correct : styles.incorrect}`} role="status">
            <span>{right ? t("grammar.correct") : t("grammar.notQuite")}</span>
            <strong>{item.answer}</strong>
            <p>{localizeGrammarPractice(item.explanation, locale)}</p>
            <div className={styles.feedbackActions}>
              <Link
                className={`${styles.linkButton} ${styles.linkSecondary}`}
                to={grammarPath({ topicId: item.topicId })}
              >
                {t("grammar.reviewLesson")}
              </Link>
              <Button variant="primary" onClick={next}>
                {contextual && last ? t("grammar.finishPractice") : t("grammar.nextQuestion")}{" "}
                <span aria-hidden="true">→</span>
              </Button>
            </div>
          </div>
        ) : null}
      </article>
    </section>
  );
}
