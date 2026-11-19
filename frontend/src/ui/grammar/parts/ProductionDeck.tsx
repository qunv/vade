import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { recordPracticeEvent } from "../../../core/api/library";
import { grammarTopic } from "../../../core/grammar/map";
import { practiceEvent, type MistakeSummary } from "../../../core/learning/signals";
import {
  checkTransformationAnswer,
  grammarTransformsForTopic,
  localizeProductionValue,
  rankedGrammarTransforms,
} from "../../../core/practice/production";
import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { useI18n } from "../../i18n";
import { usePlatform } from "../../PlatformContext";
import styles from "../Grammar.module.css";
import { grammarPath } from "./paths";
import { NoPractice, PracticeComplete } from "./PracticeStates";

/** Sentence transformations: write the rewrite, then compare with the model answer. Unscored. */
export function ProductionDeck({ topicId, mistakes }: { topicId: string; mistakes: readonly MistakeSummary[] }) {
  const { t, locale } = useI18n();
  const { api } = usePlatform();
  const scoped = topicId ? grammarTopic(topicId) : null;
  const [deck] = useState(() =>
    topicId ? grammarTransformsForTopic(topicId, mistakes) : rankedGrammarTransforms(mistakes),
  );
  const [index, setIndex] = useState(0);
  const [draft, setDraft] = useState("");
  const [checked, setChecked] = useState(false);
  const [score, setScore] = useState({ correct: 0, total: 0 });
  const [complete, setComplete] = useState(false);
  const contextual = Boolean(topicId);

  if (contextual && complete) return <PracticeComplete topic={scoped} />;
  if (!deck.length) return <NoPractice topic={scoped} />;
  const item = deck[index >= deck.length ? 0 : index];
  if (!item) return <NoPractice topic={scoped} />;
  const topic = grammarTopic(item.topicId);
  const last = index >= deck.length - 1;
  const correct = checked && checkTransformationAnswer(draft, item.answers);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (checked || !draft.trim()) return;
    const right = checkTransformationAnswer(draft, item.answers);
    setChecked(true);
    setScore((current) => ({ correct: current.correct + (right ? 1 : 0), total: current.total + 1 }));
    void recordPracticeEvent(
      api,
      practiceEvent({
        domain: "WRITING",
        activity: "GRAMMAR_TRANSFORM",
        targetKey: `transform:${item.id}`,
        correct: right,
        metadata: { drill_id: item.id },
      }),
    ).catch(() => {});
  };
  const next = () => {
    if (contextual && last) setComplete(true);
    else setIndex((index + 1) % deck.length);
    setDraft("");
    setChecked(false);
  };

  return (
    <section className={styles.production} aria-labelledby="grammar-production-title">
      {scoped ? (
        <Link className={styles.back} to={grammarPath({ topicId: scoped.id })}>
          <Icon name="arrow-left" size="sm" />
          {t("grammar.backLesson")}
        </Link>
      ) : null}
      <header className={styles.practiceHead}>
        <div>
          <span className="eyebrow">{scoped ? t("grammar.contextProduceEyebrow") : t("grammar.produceEyebrow")}</span>
          <h2 id="grammar-production-title">
            {scoped ? t("grammar.contextProduceTitle", { topic: scoped.title }) : t("grammar.produceTitle")}
          </h2>
          <p>{scoped ? t("grammar.contextProduceCopy") : t("grammar.rewriteCopy")}</p>
        </div>
        {scoped ? null : (
          <Link className={`${styles.linkButton} ${styles.linkGhost}`} to="/mistakes">
            {t("grammar.openMistakes")}
          </Link>
        )}
      </header>
      <div className={styles.session}>
        <span>{t("grammar.produceQuestion", { current: index + 1, total: deck.length })}</span>
        <span>{t("grammar.practiceScore", { correct: score.correct, answered: score.total })}</span>
      </div>
      <article className={styles.productionCard}>
        <div className={styles.practiceContext}>
          <span>{topic?.title || item.topicId}</span>
          <small>{t("grammar.rewriteTask")}</small>
        </div>
        <div className={styles.productionPrompt}>
          <p>{localizeProductionValue(item.instruction, locale)}</p>
          <blockquote>{item.source}</blockquote>
        </div>
        <form className={styles.productionForm} onSubmit={submit}>
          <label htmlFor="grammar-production-answer">{t("grammar.yourRewrite")}</label>
          <textarea
            id="grammar-production-answer"
            rows={3}
            autoComplete="off"
            spellCheck={false}
            value={draft}
            disabled={checked}
            onChange={(event) => setDraft(event.target.value)}
          />
          {!checked ? (
            <Button variant="primary" type="submit">
              {t("grammar.checkRewrite")}
            </Button>
          ) : null}
        </form>
        {checked ? (
          <div className={`${styles.feedback} ${correct ? styles.correct : styles.incorrect}`} role="status">
            <span>{correct ? t("grammar.correct") : t("grammar.notQuite")}</span>
            <strong>{item.model}</strong>
            <p>{localizeProductionValue(item.explanation, locale)}</p>
            <div className={styles.feedbackActions}>
              {correct ? null : (
                <Button
                  onClick={() => {
                    setDraft("");
                    setChecked(false);
                  }}
                >
                  {t("grammar.tryAgainRewrite")}
                </Button>
              )}
              <Button variant="primary" onClick={next}>
                {contextual && last ? t("grammar.finishPractice") : t("grammar.nextQuestion")}
              </Button>
            </div>
          </div>
        ) : null}
      </article>
    </section>
  );
}
