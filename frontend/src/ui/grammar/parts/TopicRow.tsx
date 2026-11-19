import { Link } from "react-router";
import type { GrammarTopic } from "../../../core/grammar/map";
import { grammarLesson, localizeGrammarValue } from "../../../core/grammar/lessons";
import { Icon } from "../../components/Icon";
import { useI18n } from "../../i18n";
import styles from "../Grammar.module.css";
import { grammarPath } from "./paths";

export function TopicRow({ topic }: { topic: GrammarTopic }) {
  const { t, locale } = useI18n();
  const lesson = grammarLesson(topic.id);
  const mental = lesson ? localizeGrammarValue(lesson.mentalModel, locale) : topic.summary;
  const formula = lesson?.heroFormula || lesson?.forms[0]?.formula || topic.pattern || "";
  return (
    <Link className={styles.topic} to={grammarPath({ topicId: topic.id })} data-grammar-topic={topic.id}>
      <div className={styles.topicCopy}>
        <strong>{topic.title}</strong>
        <p>{mental}</p>
        {formula ? <code>{formula}</code> : null}
      </div>
      <span className={styles.topicAction}>
        {t("grammar.openLesson")}
        <Icon name="chevron-right" size="sm" />
      </span>
    </Link>
  );
}
