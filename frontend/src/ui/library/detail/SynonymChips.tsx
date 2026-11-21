import { useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { searchLibrary } from "../../../core/api/library";
import { CaptureDialog, type CaptureDialogHandle } from "../../capture/CaptureDialog";
import { useI18n } from "../../i18n";
import { usePlatform } from "../../PlatformContext";
import styles from "../Detail.module.css";

/**
 * A sense's synonyms as actions: a synonym already in the library opens its
 * detail; any other opens Save word prefilled with it, where the learner picks
 * the sense to keep.
 */
export function SynonymChips({ synonyms }: { synonyms: readonly string[] }) {
  const { t } = useI18n();
  const { api } = usePlatform();
  const navigate = useNavigate();
  const location = useLocation();
  const dialog = useRef<CaptureDialogHandle>(null);
  const [pending, setPending] = useState<string | null>(null);

  async function explore(synonym: string) {
    if (pending) return;
    setPending(synonym);
    try {
      const wanted = normalize(synonym);
      const page = await searchLibrary(api, { query: synonym, limit: 20 });
      const saved = page.items.find((item) => normalize(item.display_text ?? "") === wanted);
      if (saved) {
        navigate(`/library/${encodeURIComponent(saved.id)}`, { state: location.state });
        return;
      }
    } catch {
      // A failed lookup still lets the learner save the word.
    } finally {
      setPending(null);
    }
    dialog.current?.open(synonym);
  }

  return (
    <div className={styles.synonyms}>
      <span className={styles.synonymsLabel}>{t("word.synonyms")}</span>
      {synonyms.map((synonym) => (
        <button
          key={synonym}
          type="button"
          className={styles.synonymChip}
          disabled={pending !== null}
          aria-busy={pending === synonym}
          aria-label={t("word.exploreSynonymA11y", { word: synonym })}
          onClick={() => void explore(synonym)}
        >
          {synonym}
        </button>
      ))}
      <CaptureDialog ref={dialog} />
    </div>
  );
}

function normalize(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}
