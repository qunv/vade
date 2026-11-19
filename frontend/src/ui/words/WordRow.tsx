import { Link } from "react-router";
import type { VocabularyListItem } from "../../core/api/vade";
import type { I18n } from "../../core/i18n/types";
import { formatDueRelativeInline } from "../../core/study/review";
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

/** A saved word, linking to its detail page. Ported from buildWordRow in app.js. */
export function WordRow({ item }: { item: VocabularyListItem & { due_at?: string | null } }) {
  const i18n = useI18n();
  const enrichment = String(item.enrichment_status || "PENDING").toLowerCase();
  const meaning =
    item.custom_meaning ||
    item.primary_meaning ||
    i18n.t(enrichment.includes("failed") ? "library.meaningUnavailable" : "library.findingMeaning");
  const state = String(item.learning_state || "NEW").toLowerCase();
  const kind = String(item.part_of_speech || item.item_type || "").toLowerCase();
  const meta = [kind, reviewContext(i18n, item, state)].filter(Boolean);
  return (
    <Link className={styles.row} to={`/library/${encodeURIComponent(item.id)}`}>
      <span className={styles.main}>
        <span className={styles.titleLine}>
          <span className={styles.title}>{item.display_text || i18n.t("word.vocabularyFallback")}</span>
          {item.phonetic ? <span className={styles.phonetic}>{item.phonetic}</span> : null}
        </span>
        <span className={styles.meaning}>{meaning}</span>
        {meta.length ? (
          <span className={styles.meta}>
            {meta.map((value) => (
              <span key={value}>{value}</span>
            ))}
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
