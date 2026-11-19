import { Link } from "react-router";
import type { GrammarTopic } from "../../../core/grammar/map";
import { useI18n } from "../../i18n";
import styles from "../Grammar.module.css";
import { EmptyIcon } from "./EmptyIcon";
import { grammarPath } from "./paths";

/** Reached the end of a scoped deck: a deliberate stopping point. */
export function PracticeComplete({ topic }: { topic: GrammarTopic | null }) {
  const { t } = useI18n();
  return (
    <section className={styles.practiceComplete}>
      <span className="eyebrow">{t("grammar.enoughEyebrow")}</span>
      <h2>{t("grammar.practiceCompleteTitle")}</h2>
      <p>{t("grammar.practiceCompleteCopy")}</p>
      <Link className={`${styles.linkButton} ${styles.linkPrimary}`} to={grammarPath({ topicId: topic?.id ?? "" })}>
        {t("grammar.backLesson")}
      </Link>
    </section>
  );
}

export function NoPractice({ topic }: { topic: GrammarTopic | null }) {
  const { t } = useI18n();
  return (
    <EmptyIcon
      icon="grammar"
      title={topic ? t("grammar.noContextPracticeTitle") : t("grammar.noPracticeTitle")}
      copy={topic ? t("grammar.noContextPracticeCopy") : t("grammar.noPracticeCopy")}
    >
      {topic ? (
        <Link className={`${styles.linkButton} ${styles.linkSecondary}`} to={grammarPath({ topicId: topic.id })}>
          {t("grammar.backLesson")}
        </Link>
      ) : null}
    </EmptyIcon>
  );
}
