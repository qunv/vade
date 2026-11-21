import { useRef, useState } from "react";
import { Link } from "react-router";
import { grammarStartRecommendation, type GrammarStartRecommendation } from "../../../core/grammar/journey";
import { GRAMMAR_GROUPS, grammarGroupTopics, grammarTopic, type GrammarTopic } from "../../../core/grammar/map";
import { filterGrammarTopics } from "../../../core/grammar/search";
import type { MistakeSummary } from "../../../core/learning/signals";
import { EmptyIcon } from "./EmptyIcon";
import { Icon } from "../../components/Icon";
import { useI18n } from "../../i18n";
import styles from "../Grammar.module.css";
import { loadGrammarJourney } from "./journey";
import { grammarPath } from "./paths";
import { TopicRow } from "./TopicRow";

/** Grammar home: where to start, then group-first browsing with search over every topic. */
export function GroupIndex({ mistakes }: { mistakes: readonly MistakeSummary[] }) {
  const { t } = useI18n();
  // Read once per visit: the lesson the learner last opened is remembered on this device.
  const [lastTopicId] = useState(() => loadGrammarJourney().lastTopicId);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const searching = query.trim() !== "";
  const recommendation = grammarStartRecommendation({ mistakes, lastTopicId });
  const recommended = grammarTopic(recommendation.topicId);

  return (
    <>
      {!searching && recommended ? <StartCard recommendation={recommendation} topic={recommended} /> : null}
      <section className={styles.index} aria-labelledby="grammar-index-title">
        {!searching ? (
          <header className={styles.sectionHeading}>
            <div>
              <span className="eyebrow">{t("grammar.browseEyebrow")}</span>
              <h2 id="grammar-index-title">{t("grammar.browseTitle")}</h2>
              <p className="muted">{t("grammar.browseCopy")}</p>
            </div>
          </header>
        ) : null}
        <details
          className={styles.searchDisclosure}
          open={open}
          onToggle={(event) => setOpen(event.currentTarget.open)}
        >
          <summary>
            <Icon name="search" size="sm" />
            <span>{t("grammar.searchGrammar")}</span>
            <span className={styles.searchChevron}>
              <Icon name="chevron-down" size="sm" />
            </span>
          </summary>
          <label className={styles.searchField}>
            <span className="sr-only">{t("grammar.searchA11y")}</span>
            <Icon name="search" />
            <input
              ref={inputRef}
              type="search"
              value={query}
              placeholder={t("grammar.searchPlaceholder")}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query ? (
              <button
                type="button"
                className={styles.searchClear}
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus({ preventScroll: true });
                }}
              >
                {t("grammar.clear")}
              </button>
            ) : null}
          </label>
        </details>
        {searching ? (
          <SearchResults query={query} />
        ) : (
          <div className={styles.groupGrid}>
            {GRAMMAR_GROUPS.map((group) => (
              <Link
                key={group.id}
                className={styles.groupCard}
                to={grammarPath({ groupId: group.id })}
                data-grammar-group={group.id}
              >
                <div className={styles.groupCardCopy}>
                  <h3>{t(group.titleKey)}</h3>
                  <p>{t(group.descriptionKey)}</p>
                  <div className={styles.subgroupPreview} aria-label={t("grammar.contains")}>
                    {group.subgroups.map((item) => (
                      <span key={item.id}>{t(item.titleKey)}</span>
                    ))}
                  </div>
                </div>
                <div className={styles.groupCardFoot}>
                  <strong>
                    {t("grammar.openGroup")} <span aria-hidden="true">→</span>
                  </strong>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

function StartCard({ recommendation, topic }: { recommendation: GrammarStartRecommendation; topic: GrammarTopic }) {
  const { t } = useI18n();
  const mode = recommendation.mode;
  const title =
    mode === "recover"
      ? t("grammar.startRecoverTitle")
      : mode === "continue"
        ? t("grammar.startContinueTitle")
        : t("grammar.startNewTitle");
  const copy =
    mode === "recover"
      ? t("grammar.startRecoverCopy", { count: Number(recommendation.evidence?.recent_wrong || 0) })
      : mode === "continue"
        ? t("grammar.startContinueCopy")
        : t("grammar.startNewCopy");
  const eyebrow =
    mode === "recover"
      ? t("grammar.startRecoverEyebrow")
      : mode === "continue"
        ? t("grammar.startContinueEyebrow")
        : t("grammar.startNewEyebrow");
  const action =
    mode === "recover"
      ? t("grammar.reviewDistinction")
      : mode === "continue"
        ? t("grammar.continueLesson")
        : t("grammar.startLesson");
  return (
    <section className={styles.startCard} data-grammar-start-mode={mode} aria-labelledby="grammar-start-title">
      <div className={styles.startCopy}>
        <span className="eyebrow">{eyebrow}</span>
        <h2 id="grammar-start-title">{title}</h2>
        <p>{copy}</p>
      </div>
      <div className={styles.startTopic}>
        <span>{topic.title}</span>
        <small>{topic.summary}</small>
      </div>
      <Link
        className={`${styles.linkButton} ${styles.linkPrimary} ${styles.startAction}`}
        to={grammarPath({ topicId: topic.id })}
      >
        {action}
      </Link>
    </section>
  );
}

function SearchResults({ query }: { query: string }) {
  const { t } = useI18n();
  const matches = filterGrammarTopics({ query });
  if (!matches.length) return <EmptyIcon icon="search" title={t("grammar.emptyTitle")} copy={t("grammar.emptyCopy")} />;
  const groups = GRAMMAR_GROUPS.map((group) => {
    const ids = new Set(grammarGroupTopics(group.id).map((item) => item.id));
    return { group, topics: matches.filter((item) => ids.has(item.id)) };
  }).filter((item) => item.topics.length);
  return (
    <section className={styles.searchResults} aria-labelledby="grammar-search-title">
      <header className={styles.sectionHeading}>
        <div>
          <span className="eyebrow">{t("grammar.searchResultsEyebrow")}</span>
          <h2 id="grammar-search-title">{t("grammar.searchResultsTitle", { count: matches.length })}</h2>
          <p className="muted">{t("grammar.searchResultsCopy")}</p>
        </div>
      </header>
      <div className={styles.searchGroups}>
        {groups.map(({ group, topics }) => (
          <section key={group.id} className={styles.searchGroup}>
            <header>
              <strong>{t(group.titleKey)}</strong>
              <span>{t("grammar.topicCount", { count: topics.length })}</span>
            </header>
            <div className={styles.topicList}>
              {topics.map((item) => (
                <TopicRow key={item.id} topic={item} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </section>
  );
}
