import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { checkGrammarQuickAnswer } from "../../../core/grammar/journey";
import { localizeGrammarValue } from "../../../core/grammar/lessons";
import type { GrammarGroup, GrammarTopic } from "../../../core/grammar/map";
import { grammarPracticeForTopic } from "../../../core/grammar/practice";
import type {
  GrammarComparison,
  GrammarLesson,
  GrammarLocale,
  GrammarMistake,
  GrammarQuickCheck,
} from "../../../core/grammar/types";
import { recordPracticeEvent } from "../../../core/api/library";
import { practiceEvent } from "../../../core/learning/signals";
import { grammarTransformsForTopic } from "../../../core/practice/production";
import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { useI18n } from "../../i18n";
import { usePlatform } from "../../PlatformContext";
import styles from "../Grammar.module.css";
import { grammarPath } from "./paths";
import { LessonSection } from "./Section";

const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

interface QuickState {
  answer: string;
  checked: boolean;
  correct: boolean;
}
const FRESH_QUICK: QuickState = { answer: "", checked: false, correct: false };

/** A finite lesson: the core, a quick check, a deliberate stop, then optional depth. */
export function TopicLesson({
  topic,
  lesson,
  group,
}: {
  topic: GrammarTopic;
  lesson: GrammarLesson;
  group: GrammarGroup | null;
}) {
  const { t, locale } = useI18n();
  const [quick, setQuick] = useState<QuickState>(FRESH_QUICK);
  const mental = localizeGrammarValue(lesson.mentalModel, locale);
  const formula = lesson.heroFormula || lesson.forms[0]?.formula || "";
  return (
    <article className={styles.lesson} aria-labelledby="grammar-lesson-title">
      <Link className={styles.back} to={group ? grammarPath({ groupId: group.id }) : grammarPath()}>
        <Icon name="arrow-left" size="sm" />
        {group ? t(group.titleKey) : t("grammar.backGroups")}
      </Link>
      <header className={styles.lessonHero}>
        <span className="eyebrow">{t("grammar.lessonEyebrow")}</span>
        <h2 id="grammar-lesson-title">{topic.title}</h2>
        <p>{mental}</p>
        <div className={styles.heroFormula}>
          <span>{t("grammar.corePattern")}</span>
          <code>{formula}</code>
        </div>
      </header>
      <div className={styles.lessonBody}>
        <section className={styles.core} aria-label={t("grammar.coreLesson")}>
          {lesson.forms.length ? (
            <LessonSection title={t("grammar.form")} copy={t("grammar.formCopy")}>
              <div className={`${styles.formGrid} ${lesson.forms.length === 4 ? styles.formGrid4 : ""}`}>
                {lesson.forms.map((entry) => (
                  <article key={entry.formula} className={styles.formCard}>
                    <span>{localizeGrammarValue(entry.label, locale)}</span>
                    <code>{entry.formula}</code>
                    <p>{entry.example}</p>
                    {entry.note ? <small>{localizeGrammarValue(entry.note, locale)}</small> : null}
                  </article>
                ))}
              </div>
            </LessonSection>
          ) : null}
          {lesson.uses.length ? (
            <LessonSection title={t("grammar.whenToUse")} copy={t("grammar.whenToUseCopy")}>
              <div className={styles.useGrid}>
                {lesson.uses.map((entry) => (
                  <article key={entry.example} className={styles.useCard}>
                    <strong>{localizeGrammarValue(entry.title, locale)}</strong>
                    <p>{localizeGrammarValue(entry.copy, locale)}</p>
                    <blockquote>{entry.example}</blockquote>
                  </article>
                ))}
              </div>
            </LessonSection>
          ) : null}
          {lesson.comparisons.length ? (
            <LessonSection title={t("grammar.compareWith")} copy={t("grammar.compareCopy")}>
              <div className={styles.compareList}>
                {lesson.comparisons.map((entry) => (
                  <Comparison key={`${entry.left.example}|${entry.right.example}`} entry={entry} locale={locale} />
                ))}
              </div>
            </LessonSection>
          ) : null}
        </section>
        {lesson.quickCheck ? (
          <QuickCheck topic={topic} item={lesson.quickCheck} quick={quick} setQuick={setQuick} />
        ) : null}
        {quick.checked ? <LessonStop topic={topic} mental={mental} formula={formula} /> : null}
        <Deepen lesson={lesson} />
      </div>
    </article>
  );
}

function Comparison({ entry, locale }: { entry: GrammarComparison; locale: GrammarLocale }) {
  return (
    <article className={styles.compareCard}>
      <h4>{localizeGrammarValue(entry.title, locale)}</h4>
      <div className={styles.compareSides}>
        {[entry.left, entry.right].map((side) => (
          <div key={side.label + side.example}>
            <strong>{side.label}</strong>
            <code>{side.example}</code>
            {side.meaning ? <span>{localizeGrammarValue(side.meaning, locale)}</span> : null}
          </div>
        ))}
      </div>
      <p className={styles.compareRule}>{localizeGrammarValue(entry.rule, locale)}</p>
    </article>
  );
}

function Deepen({ lesson }: { lesson: GrammarLesson }) {
  const { t, locale } = useI18n();
  if (!lesson.markers.length && !lesson.mistakes.length && !lesson.notes.length) return null;
  return (
    <details className={styles.deepen}>
      <summary>
        <div>
          <span className="eyebrow">{t("common.optional")}</span>
          <strong>{t("grammar.deepenTitle")}</strong>
          <small>{t("grammar.deepenCopy")}</small>
        </div>
        <Icon name="chevron-down" size="sm" />
      </summary>
      <div className={styles.deepenBody}>
        {lesson.markers.length ? (
          <LessonSection title={t("grammar.signalWords")} copy={t("grammar.signalWordsCopy")}>
            <div className={styles.markerList}>
              {lesson.markers.map((marker) => (
                <code key={marker}>{marker}</code>
              ))}
            </div>
          </LessonSection>
        ) : null}
        {lesson.mistakes.length ? (
          <LessonSection
            title={t("grammar.commonMistakes")}
            copy={t("grammar.commonMistakesCopy")}
            className={styles.mistakesSection}
          >
            <div className={styles.mistakeList}>
              {lesson.mistakes.map((entry) => (
                <Mistake key={entry.wrong} entry={entry} locale={locale} />
              ))}
            </div>
          </LessonSection>
        ) : null}
        {lesson.notes.length ? (
          <LessonSection title={t("grammar.notes")}>
            <div className={styles.noteList}>
              {lesson.notes.map((entry) => {
                const note = localizeGrammarValue(entry, locale);
                return (
                  <p key={note}>
                    <Icon name="info" size="sm" />
                    <span>{note}</span>
                  </p>
                );
              })}
            </div>
          </LessonSection>
        ) : null}
      </div>
    </details>
  );
}

function Mistake({ entry, locale }: { entry: GrammarMistake; locale: GrammarLocale }) {
  const { t } = useI18n();
  return (
    <article className={styles.mistakeCard}>
      <div>
        <span className={styles.wrong}>{t("grammar.incorrect")}</span>
        <code>{entry.wrong}</code>
      </div>
      <div>
        <span className={styles.right}>{t("grammar.correct")}</span>
        <code>{entry.right}</code>
      </div>
      <p>{localizeGrammarValue(entry.why, locale)}</p>
    </article>
  );
}

function QuickCheck({
  topic,
  item,
  quick,
  setQuick,
}: {
  topic: GrammarTopic;
  item: GrammarQuickCheck;
  quick: QuickState;
  setQuick: (next: QuickState) => void;
}) {
  const { t, locale } = useI18n();
  const { api } = usePlatform();
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!quick.checked) return;
    const feedback = feedbackRef.current;
    feedback?.focus({ preventScroll: true });
    feedback?.scrollIntoView?.({ block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [quick.checked]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (quick.checked || !draft.trim()) return;
    const correct = checkGrammarQuickAnswer(draft, item.answer);
    setQuick({ answer: draft, checked: true, correct });
    void recordPracticeEvent(
      api,
      practiceEvent({
        domain: "GRAMMAR",
        activity: "QUICK_CHECK",
        targetKey: topic.id,
        correct,
        metadata: { lesson_id: topic.id },
      }),
    ).catch(() => {});
  };
  const retry = () => {
    setDraft("");
    setQuick(FRESH_QUICK);
    // The input is re-enabled after this render commits.
    window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 0);
  };

  return (
    <section className={styles.quickCheck} data-grammar-quick-topic={topic.id}>
      <span className="eyebrow">{t("grammar.quickCheck")}</span>
      <h3>{localizeGrammarValue(item.prompt, locale)}</h3>
      <form className={styles.quickForm} onSubmit={submit}>
        <label htmlFor="grammar-quick-answer">{t("grammar.typeAnswer")}</label>
        <div>
          <input
            id="grammar-quick-answer"
            ref={inputRef}
            type="text"
            autoComplete="off"
            spellCheck={false}
            value={quick.checked ? quick.answer : draft}
            disabled={quick.checked}
            onChange={(event) => setDraft(event.target.value)}
          />
          {!quick.checked ? (
            <Button variant="primary" type="submit">
              {t("grammar.checkAnswer")}
            </Button>
          ) : null}
        </div>
      </form>
      {quick.checked ? (
        <div
          ref={feedbackRef}
          className={`${styles.quickFeedback} ${quick.correct ? styles.correct : styles.incorrect}`}
          role="status"
          tabIndex={-1}
        >
          <span>{quick.correct ? t("grammar.correct") : t("grammar.notQuite")}</span>
          <strong>{item.answer}</strong>
          <p>{localizeGrammarValue(item.why, locale)}</p>
          {quick.correct ? null : <Button onClick={retry}>{t("common.tryAgain")}</Button>}
        </div>
      ) : null}
    </section>
  );
}

function LessonStop({ topic, mental, formula }: { topic: GrammarTopic; mental: string; formula: string }) {
  const { t } = useI18n();
  const practiceCount = grammarPracticeForTopic(topic.id).length;
  const produceCount = grammarTransformsForTopic(topic.id).length;
  return (
    <section className={styles.lessonStop} aria-labelledby="grammar-stop-title">
      <span className="eyebrow">{t("grammar.enoughEyebrow")}</span>
      <h3 id="grammar-stop-title">{t("grammar.enoughTitle")}</h3>
      <p>{mental}</p>
      <div className={styles.stopAnchor}>
        <span>{t("grammar.keepPattern")}</span>
        <code>{formula}</code>
      </div>
      <small>{t("grammar.enoughCopy")}</small>
      <div className={styles.stopActions}>
        {practiceCount ? (
          <Link
            className={`${styles.linkButton} ${styles.linkPrimary}`}
            to={grammarPath({ topicId: topic.id, tab: "practice" })}
          >
            {t("grammar.practiceThis")}
          </Link>
        ) : null}
        {produceCount ? (
          <Link
            className={`${styles.linkButton} ${styles.linkSecondary}`}
            to={grammarPath({ topicId: topic.id, tab: "produce" })}
          >
            {t("grammar.tryRewrite")}
          </Link>
        ) : null}
      </div>
    </section>
  );
}
