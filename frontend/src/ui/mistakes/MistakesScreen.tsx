import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { messageKeyFor } from "../../core/api/errors";
import { getPracticeMistakes, type MistakeItem } from "../../core/api/vade";
import { mistakeContrastLabel, mistakePracticePath, mistakeTargetLabel } from "../../core/coach/mistake-label";
import { mistakePriority } from "../../core/learning/signals";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { Icon } from "../components/Icon";
import { useI18n } from "../i18n";
import { usePlatform } from "../PlatformContext";
import { SessionStatus } from "../screens/SessionStatus";
import styles from "./Mistakes.module.css";

const DOMAIN_ORDER = ["GRAMMAR", "PRONUNCIATION", "LISTENING", "VOCABULARY", "WRITING", "SPEAKING"] as const;

/** "Practice again" (`/mistakes`): recent practice misses grouped by skill. Ported from mistake-view.js. */
export function MistakesScreen() {
  const i18n = useI18n();
  const { t } = i18n;
  const { api } = usePlatform();
  const mistakes = useQuery({ queryKey: ["mistakes", "all"], queryFn: () => getPracticeMistakes(api, 50) });

  if (mistakes.isError) {
    return (
      <EmptyState
        role="alert"
        title={t(messageKeyFor(mistakes.error))}
        actions={
          <Button variant="primary" onClick={() => void mistakes.refetch()}>
            {t("common.tryAgain")}
          </Button>
        }
      />
    );
  }
  if (!mistakes.data) return <SessionStatus message={t("common.loading")} />;

  const sorted = [...mistakes.data].sort((a, b) => mistakePriority(b) - mistakePriority(a));
  const groups = DOMAIN_ORDER.map((domain) => ({
    domain,
    items: sorted.filter((item) => item.domain === domain),
  })).filter((group) => group.items.length);

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <span className="eyebrow">{t("mistakes.eyebrow")}</span>
        <h1>{t("mistakes.title")}</h1>
        <p className="muted">{t("mistakes.description")}</p>
      </header>
      {groups.length ? (
        <>
          <section className={styles.principle}>
            <Icon name="info" size="sm" />
            <div>
              <strong>{t("mistakes.principleTitle")}</strong>
              <span>{t("mistakes.principleCopy")}</span>
            </div>
          </section>
          <div className={styles.groups}>
            {groups.map((group) => (
              <section key={group.domain} className={styles.group} aria-labelledby={`mistakes-${group.domain}`}>
                <header>
                  <div>
                    <span className="eyebrow">{t(`mistakes.domain.${group.domain.toLowerCase()}`)}</span>
                    <h2 id={`mistakes-${group.domain}`}>{i18n.plural("mistakes.groupTitle", group.items.length)}</h2>
                  </div>
                  <Link className={styles.ghost} to={mistakePracticePath(group.items[0] ?? group.domain)}>
                    {t("mistakes.practiceDomain")}
                  </Link>
                </header>
                <div className={styles.list}>
                  {group.items.map((item) => (
                    <MistakeCard key={`${item.domain}-${item.target_key}`} item={item} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        </>
      ) : (
        <section className={styles.empty}>
          <div className={styles.emptyIcon} aria-hidden="true">
            <Icon name="check" />
          </div>
          <strong>{t("mistakes.emptyTitle")}</strong>
          <p>{t("mistakes.emptyCopy")}</p>
          <div className={styles.emptyActions}>
            <Link className={`${styles.action} ${styles.primaryAction}`} to="/grammar">
              {t("mistakes.practiceGrammar")}
            </Link>
            <Link className={styles.action} to="/ipa">
              {t("mistakes.practiceIPA")}
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}

function MistakeCard({ item }: { item: MistakeItem }) {
  const { t } = useI18n();
  const contrast = mistakeContrastLabel(item);
  const accuracy = Math.round(Number(item.accuracy ?? 0) * 100);
  return (
    <article className={styles.card}>
      <div className={styles.main}>
        <strong>{mistakeTargetLabel(item)}</strong>
        {contrast ? <span>{t("mistakes.confusedWith", { contrast })}</span> : null}
      </div>
      <div className={styles.stats}>
        <span>
          <strong>{Number(item.mistakes ?? 0)}</strong>
          <small>{t("mistakes.misses")}</small>
        </span>
        <span>
          <strong>{accuracy}%</strong>
          <small>{t("mistakes.accuracy")}</small>
        </span>
      </div>
      <Link className={styles.action} to={mistakePracticePath(item)}>
        {t("mistakes.practiceAgain")}
      </Link>
    </article>
  );
}
