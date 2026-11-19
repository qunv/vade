import { useEffect } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router";
import { grammarLesson } from "../../core/grammar/lessons";
import { GRAMMAR_GROUPS, canonicalGrammarTopicId, grammarTopic } from "../../core/grammar/map";
import { useI18n } from "../i18n";
import styles from "./Grammar.module.css";
import { GroupDetail } from "./parts/GroupDetail";
import { GroupIndex } from "./parts/GroupIndex";
import { rememberGrammarTopic } from "./parts/journey";
import { useGrammarMistakes } from "./parts/mistakes";
import { GRAMMAR_TABS, grammarPath, type GrammarTab } from "./parts/paths";
import { PracticeDeck } from "./parts/PracticeDeck";
import { ProductionDeck } from "./parts/ProductionDeck";
import { TopicLesson } from "./parts/TopicLesson";

const groupForTopic = (topicId: string) =>
  GRAMMAR_GROUPS.find((group) => group.subgroups.some((subgroup) => subgroup.topicIds.includes(topicId))) ?? null;

/**
 * Grammar (`/grammar`, `/grammar/group/:groupId`, `/grammar/:topicId`, `?tab=learn|practice|produce`),
 * ported from extension/chrome/lib/grammar-view.js. Practice here is unscored: it records practice
 * events and never schedules or grades a review.
 */
export function GrammarScreen() {
  const { t } = useI18n();
  const params = useParams();
  const [search] = useSearchParams();
  const requested = search.get("tab");
  const tab: GrammarTab = GRAMMAR_TABS.find((candidate) => candidate === requested) ?? "learn";
  const topicId = canonicalGrammarTopicId(params.topicId);
  const group = GRAMMAR_GROUPS.find((item) => item.id === params.groupId) ?? null;
  const mistakes = useGrammarMistakes();
  const lesson = topicId ? grammarLesson(topicId) : null;
  const topic = topicId ? grammarTopic(topicId) : null;

  const unknown = Boolean(params.topicId && !topic) || Boolean(params.groupId && !group);
  // Lessons need their content; without it the learner lands on the index (practice stays reachable).
  const lessonMissing = tab === "learn" && Boolean(topic) && !lesson;
  const remembered = tab === "learn" && lesson ? topicId : "";
  useEffect(() => {
    if (remembered) rememberGrammarTopic(remembered);
  }, [remembered]);

  if (unknown || lessonMissing) return <Navigate to={grammarPath({ tab })} replace />;

  const nested = Boolean(topic || group);
  const tabLabels: Record<GrammarTab, string> = {
    learn: t("grammar.learn"),
    practice: t("grammar.adaptivePractice"),
    produce: t("grammar.rewritePractice"),
  };

  let content;
  if (!mistakes.ready) {
    content = (
      <p className="muted" role="status">
        {t("common.loading")}
      </p>
    );
  } else if (tab === "practice") {
    content = <PracticeDeck key={topicId} topicId={topicId} mistakes={mistakes.grammar} />;
  } else if (tab === "produce") {
    content = <ProductionDeck key={topicId} topicId={topicId} mistakes={mistakes.writing} />;
  } else if (topic && lesson) {
    content = <TopicLesson key={topic.id} topic={topic} lesson={lesson} group={groupForTopic(topic.id)} />;
  } else if (group) {
    content = <GroupDetail group={group} />;
  } else {
    content = <GroupIndex mistakes={mistakes.grammar} />;
  }

  return (
    <div className={`${styles.page} ${nested ? styles.pageNested : ""}`}>
      {nested ? null : (
        <header className={styles.head}>
          <span className="eyebrow">{t("grammar.eyebrow")}</span>
          <h1>{t("grammar.title")}</h1>
          <p className="muted">{t("grammar.description")}</p>
        </header>
      )}
      <div className={styles.modeTabs} role="tablist" aria-label={t("grammar.modeA11y")}>
        {GRAMMAR_TABS.map((key) => (
          <Link
            key={key}
            role="tab"
            replace
            className={`${styles.modeTab} ${tab === key ? styles.modeTabActive : ""}`}
            aria-selected={tab === key}
            to={grammarPath({ topicId, tab: key })}
          >
            {tabLabels[key]}
          </Link>
        ))}
      </div>
      <div className={styles.content}>{content}</div>
    </div>
  );
}
