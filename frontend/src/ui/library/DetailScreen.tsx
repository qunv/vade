import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { messageKeyFor } from "../../core/api/errors";
import {
  getVocabularyDetail,
  updateVocabulary,
  type VocabularyDetail,
  type VocabularyPatch,
} from "../../core/api/library";
import { getLearningPreferences, type LearningPreferences } from "../../core/api/vade";
import { speakText } from "../../core/ipa/pronunciation";
import { primaryPartOfSpeech, primaryPhonetic } from "../../core/library/vocabulary";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { Icon } from "../components/Icon";
import { Tabs, type TabItem } from "../components/Tabs";
import { useI18n } from "../i18n";
import { usePlatform } from "../PlatformContext";
import { SessionStatus } from "../screens/SessionStatus";
import styles from "./Detail.module.css";
import { LearningTab } from "./detail/LearningTab";
import { PracticeTab } from "./detail/PracticeTab";
import { useDetailMutation } from "./detail/useDetailMutation";
import { WordTab } from "./detail/WordTab";

type DetailTab = "word" | "learning" | "practice";
const TABS: readonly DetailTab[] = ["word", "learning", "practice"];
const NO_PREFERENCES: LearningPreferences = {};

function returnTarget(state: unknown): string {
  if (typeof state === "object" && state !== null && "returnTo" in state) {
    const value = state.returnTo;
    if (typeof value === "string" && value.startsWith("/library")) return value;
  }
  return "/library";
}

/** Word Detail: meanings and memory, learning schedule, and unscored practice. */
export function DetailScreen() {
  const { t } = useI18n();
  const { api } = usePlatform();
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const requested = params.get("tab");
  const tab: DetailTab = TABS.find((candidate) => candidate === requested) ?? "word";

  const detail = useQuery({ queryKey: ["vocabulary", id], queryFn: () => getVocabularyDetail(api, id) });
  // Preferences only gate optional features: a failure must not block the detail.
  const preferences = useQuery({
    queryKey: ["learning-preferences"],
    queryFn: () => getLearningPreferences(api).catch(() => NO_PREFERENCES),
  });

  if (detail.isError) {
    return (
      <EmptyState
        role="alert"
        title={t(messageKeyFor(detail.error))}
        actions={
          <Button variant="primary" onClick={() => void detail.refetch()}>
            {t("common.tryAgain")}
          </Button>
        }
      />
    );
  }
  if (!detail.data || !preferences.data) return <SessionStatus message={t("common.loading")} />;

  const data = detail.data;
  const prefs = preferences.data;
  const items: TabItem<DetailTab>[] = [
    { key: "word", label: t("word.tabWord") },
    { key: "learning", label: t("word.tabLearning") },
    { key: "practice", label: t("word.tabPractice") },
  ];

  return (
    <div className={styles.page}>
      <div className={styles.backline}>
        <button type="button" className={styles.backButton} onClick={() => void navigate(returnTarget(location.state))}>
          <Icon name="arrow-left" size="sm" />
          <span>{t("word.backLibrary")}</span>
        </button>
      </div>
      <DetailHeader detail={data} preferences={prefs} />
      <Tabs
        items={items}
        selected={tab}
        label={t("word.tabsA11y")}
        onSelect={(key) => setParams({ tab: key }, { replace: true, state: location.state })}
      >
        <div className={styles.panelStack}>
          {tab === "word" ? <WordTab detail={data} /> : null}
          {tab === "learning" ? <LearningTab detail={data} /> : null}
          {tab === "practice" ? <PracticeTab detail={data} preferences={prefs} /> : null}
        </div>
      </Tabs>
    </div>
  );
}

function DetailHeader({ detail, preferences }: { detail: VocabularyDetail; preferences: LearningPreferences }) {
  const { t } = useI18n();
  const { api } = usePlatform();
  const run = useDetailMutation(detail.id);
  const [pending, setPending] = useState(false);
  const menu = useRef<HTMLDetailsElement>(null);
  const item = detail.item;
  const archived = detail.status === "ARCHIVED";

  async function update(patch: VocabularyPatch, message: string) {
    setPending(true);
    await run(() => updateVocabulary(api, detail.id, detail.version, patch), message);
    setPending(false);
  }

  return (
    <header className={styles.top}>
      <div className={styles.title}>
        <span className="eyebrow">
          {`${String(item.language ?? "").toUpperCase()} → ${String(detail.translation_language ?? "").toUpperCase()}`}
        </span>
        <h1>{item.display_text || t("word.vocabularyFallback")}</h1>
        <div className={styles.sub}>
          <span>{primaryPhonetic(detail)}</span>
          <span>{primaryPartOfSpeech(detail.meanings)}</span>
          <button
            type="button"
            className={styles.speak}
            onClick={() => speakText(item.display_text, item.language, preferences.preferred_pronunciation_locale)}
          >
            <Icon name="volume" size="sm" />
            <span>{t("word.pronounce")}</span>
          </button>
          {archived ? <span className={styles.badge}>{t("word.archived")}</span> : null}
        </div>
      </div>
      <div className={styles.headerActions}>
        <button
          type="button"
          className={`${styles.favorite} ${detail.favorite ? styles.favoriteActive : ""}`}
          aria-label={detail.favorite ? t("word.favoriteRemove") : t("word.favoriteAdd")}
          aria-pressed={detail.favorite}
          disabled={pending}
          onClick={() => void update({ favorite: !detail.favorite }, t("word.favoriteUpdated"))}
        >
          <Icon name="star" />
        </button>
        <details ref={menu} className={styles.more}>
          <summary aria-label={t("word.moreActions")}>
            <Icon name="more-horizontal" />
          </summary>
          <div className={styles.menu}>
            <button
              type="button"
              className={`${styles.menuAction} ${archived ? "" : styles.danger}`}
              disabled={pending}
              onClick={() => {
                if (menu.current) menu.current.open = false;
                void update(
                  { status: archived ? "ACTIVE" : "ARCHIVED" },
                  archived ? t("word.restored") : t("word.archivedToast"),
                );
              }}
            >
              <Icon name="archive" size="sm" />
              <span>{archived ? t("word.restore") : t("word.archive")}</span>
            </button>
          </div>
        </details>
      </div>
    </header>
  );
}
