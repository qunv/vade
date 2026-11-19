import { Link } from "react-router";
import { grammarGroupGuide, localizeGrammarValue, type GrammarGroupGuide } from "../../../core/grammar/lessons";
import { grammarGroupTopics, type GrammarGroup, type GrammarSubgroup } from "../../../core/grammar/map";
import { Icon } from "../../components/Icon";
import { useI18n } from "../../i18n";
import styles from "../Grammar.module.css";
import { grammarPath } from "./paths";
import { TopicRow } from "./TopicRow";

/** One group: its mental model, then subgroups with their topics. */
export function GroupDetail({ group }: { group: GrammarGroup }) {
  const { t } = useI18n();
  const guide = grammarGroupGuide(group.id);
  return (
    <section className={styles.groupDetail} aria-labelledby="grammar-group-title">
      <Link className={styles.back} to={grammarPath()}>
        <Icon name="arrow-left" size="sm" />
        {t("grammar.backGroups")}
      </Link>
      <header className={styles.detailHero}>
        <div>
          <span className="eyebrow">{t("grammar.grammarGroup")}</span>
          <h2 id="grammar-group-title">{t(group.titleKey)}</h2>
          <p>{t(group.descriptionKey)}</p>
        </div>
      </header>
      {guide ? <GroupGuide guide={guide} /> : null}
      <div className={styles.subgroupList}>
        {group.subgroups.map((subgroup, index) => (
          <Subgroup key={subgroup.id} group={group} subgroup={subgroup} defaultOpen={index === 0} />
        ))}
      </div>
    </section>
  );
}

function GroupGuide({ guide }: { guide: GrammarGroupGuide }) {
  const { t, locale } = useI18n();
  return (
    <section className={styles.guide} aria-labelledby="grammar-guide-title">
      <div className={styles.guideHead}>
        <span className="eyebrow">{t("grammar.mentalModel")}</span>
        <h3 id="grammar-guide-title">{localizeGrammarValue(guide.title, locale)}</h3>
      </div>
      <div className={styles.anchorStrip}>
        {guide.rows.map((row) => (
          <span key={row.label}>
            <strong>{row.label}</strong>
            <small>{localizeGrammarValue(row.cue, locale)}</small>
          </span>
        ))}
      </div>
      <details className={styles.guideDetails}>
        <summary>
          {t("grammar.seeFullMentalModel")}
          <Icon name="chevron-down" size="sm" />
        </summary>
        <p className={styles.guideCopy}>{localizeGrammarValue(guide.copy, locale)}</p>
        <div className={styles.guideGrid}>
          {guide.rows.map((row) => (
            <article key={row.label}>
              <strong>{row.label}</strong>
              <span>{localizeGrammarValue(row.cue, locale)}</span>
              <code>{row.formula}</code>
            </article>
          ))}
        </div>
      </details>
    </section>
  );
}

function Subgroup({
  group,
  subgroup,
  defaultOpen,
}: {
  group: GrammarGroup;
  subgroup: GrammarSubgroup;
  defaultOpen: boolean;
}) {
  const { t } = useI18n();
  const topics = grammarGroupTopics(group.id, subgroup.id);
  return (
    <details className={styles.subgroup} open={defaultOpen || undefined}>
      <summary>
        <div>
          <strong>{t(subgroup.titleKey)}</strong>
          <span>{t("grammar.topicCount", { count: topics.length })}</span>
        </div>
        <Icon name="chevron-down" size="sm" />
      </summary>
      <div className={styles.topicList}>
        {topics.map((item) => (
          <TopicRow key={item.id} topic={item} />
        ))}
      </div>
    </details>
  );
}
