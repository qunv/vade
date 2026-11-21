import { useI18n } from "../i18n";
import styles from "./WiktionaryCredit.module.css";

// Offline meanings from the embedded lexicon carry this source name; their
// CC BY-SA licence asks for attribution wherever they are shown.
export const WIKTIONARY_SOURCE = "wiktionary";

/** Credits Wiktionary when any shown meaning came from the offline lexicon. */
export function WiktionaryCredit({ sources }: { sources: readonly (string | null | undefined)[] }) {
  const { t } = useI18n();
  if (!sources.includes(WIKTIONARY_SOURCE)) return null;
  return (
    <p className={styles.credit}>
      {t("word.attributionLead")}{" "}
      <a href="https://vi.wiktionary.org/" target="_blank" rel="noopener noreferrer">
        Wiktionary
      </a>
      {" · "}
      <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">
        CC BY-SA 4.0
      </a>
    </p>
  );
}
