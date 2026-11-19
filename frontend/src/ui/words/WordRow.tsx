import { Link } from "react-router";
import type { VocabularyListItem } from "../../core/api/vade";
import type { I18n } from "../../core/i18n/types";
import { formatDueRelativeInline } from "../../core/study/review";
import { Icon } from "../components/Icon";
import { useI18n } from "../i18n";
import styles from "./WordRow.module.css";

export function learningStateLabel(i18n: I18n, state: string): string {
  if (state === "new") return i18n.t("library.stateNotStudied");
  if (state === "difficult") return i18n.t("library.stateNeedsAttention");
  if (state === "mature") return i18n.t("library.stateLongTerm");
  const key = `status.${state.replaceAll("_", "-")}`;
  const direct = i18n.t(key);
  return direct !== key ? direct : state.replaceAll("_", " ");
}

function reviewContext(i18n: I18n, item: VocabularyListItem & { due_at?: string | null }, state: string): string {
  if (state === "new") return "";
  const dueAt = item.due_at ?? item.next_due_at ?? null;
  const due = dueAt ? Date.parse(dueAt) : NaN;
  if (!Number.isFinite(due)) return "";
  if (due <= Date.now()) return i18n.t("library.dueNow");
  const relative = formatDueRelativeInline(i18n, dueAt);
  return relative ? i18n.t("library.nextReview", { relative }) : "";
}

/**
 * A saved word, linking to its detail page. Ported from buildWordRow in app.js.
 * `list` rows sit flush inside a bordered list (Library); `compact` rows are cards (Today).
 * `returnTo` is where the detail page's Back button goes.
 */
export function WordRow({
  item,
  variant = "compact",
  returnTo,
}: {
  item: VocabularyListItem & { due_at?: string | null };
  variant?: "compact" | "list";
  returnTo?: string;
}) {
  const i18n = useI18n();
  const enrichment = String(item.enrichment_status || "PENDING").toLowerCase();
  const meaning =
    item.custom_meaning ||
    item.primary_meaning ||
    i18n.t(enrichment.includes("failed") ? "library.meaningUnavailable" : "library.findingMeaning");
  const state = String(item.learning_state || "NEW").toLowerCase();
  const kind = String(item.part_of_speech || item.item_type || "").toLowerCase();
  const meta = [kind, reviewContext(i18n, item, state)].filter(Boolean);
  const enrichmentNote =
    enrichment === "ready" || enrichment === "partial"
      ? null
      : i18n.t(enrichment.includes("failed") ? "library.wordDataAttention" : "library.findingWordData");
  return (
    <Link
      className={`${styles.row} ${variant === "list" ? styles.listRow : ""}`}
      to={`/library/${encodeURIComponent(item.id)}`}
      state={returnTo ? { returnTo } : undefined}
    >
      <span className={styles.main}>
        <span className={styles.titleLine}>
          <span className={styles.title}>{item.display_text || i18n.t("word.vocabularyFallback")}</span>
          {item.phonetic ? <span className={styles.phonetic}>{item.phonetic}</span> : null}
          {item.favorite ? (
            <span className={styles.favorite} role="img" aria-label={i18n.t("library.favoriteA11y")}>
              <Icon name="star" size="sm" />
            </span>
          ) : null}
        </span>
        <span className={styles.meaning}>{meaning}</span>
        {meta.length || enrichmentNote ? (
          <span className={styles.meta}>
            {meta.map((value) => (
              <span key={value}>{value}</span>
            ))}
            {enrichmentNote ? (
              <span className={`${styles.enrichment} ${enrichment.includes("failed") ? styles.failed : ""}`}>
                {enrichmentNote}
              </span>
            ) : null}
          </span>
        ) : null}
      </span>
      <span className={`${styles.state} ${styles[state] ?? ""}`}>
        <span className={styles.dot} aria-hidden="true" />
        {learningStateLabel(i18n, state)}
      </span>
    </Link>
  );
}
