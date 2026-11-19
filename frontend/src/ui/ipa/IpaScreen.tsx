import { Link, useSearchParams } from "react-router";
import { useI18n } from "../i18n";
import styles from "./Ipa.module.css";
import { useAudio } from "./parts/audio";
import { useIpaMistakes, usePronunciationLocale, useRecentWords } from "./parts/data";
import { Explorer } from "./parts/Explorer";
import { ListeningLab } from "./parts/ListeningLab";
import { PracticeSection } from "./parts/PracticeSection";
import { SpeakingPractice } from "./parts/SpeakingPractice";

const TABS = ["explore", "practice", "listening", "speaking"] as const;
type Tab = (typeof TABS)[number];

const LABELS: Record<Tab, string> = {
  explore: "ipa.explore",
  practice: "ipa.practice",
  listening: "ipa.listeningLab",
  speaking: "ipa.speaking",
};

/**
 * IPA & pronunciation (`/ipa?tab=explore|practice|listening|speaking`), ported from
 * extension/chrome/lib/ipa-view.js, listening-lab.js and speaking-practice.js. Practice is unscored:
 * it records practice events and never becomes a review; speaking is a timed self-check (no recording).
 */
export function IpaScreen() {
  const { t } = useI18n();
  const [search] = useSearchParams();
  const requested = search.get("tab");
  const tab: Tab = TABS.find((candidate) => candidate === requested) ?? "explore";
  const preferences = usePronunciationLocale();
  const { status, controls } = useAudio(preferences.locale);

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <span className="eyebrow">{t("ipa.eyebrow")}</span>
        <h1>{t("ipa.title")}</h1>
        <p className="muted">{t("ipa.description")}</p>
      </header>
      <div className={styles.modeTabs} role="tablist" aria-label={t("ipa.modeA11y")}>
        {TABS.map((key) => (
          <Link
            key={key}
            role="tab"
            replace
            className={`${styles.modeTab} ${tab === key ? styles.modeTabActive : ""}`}
            aria-selected={tab === key}
            to={`?tab=${key}`}
          >
            {t(LABELS[key])}
          </Link>
        ))}
      </div>
      {preferences.ready ? (
        <Section tab={tab} audio={controls} />
      ) : (
        <p className="muted" role="status">
          {t("common.loading")}
        </p>
      )}
      <p className="sr-only" role="status" aria-live="polite">
        {status}
      </p>
    </div>
  );
}

function Section({ tab, audio }: { tab: Tab; audio: ReturnType<typeof useAudio>["controls"] }) {
  if (tab === "practice") return <PracticeTab audio={audio} />;
  if (tab === "listening") return <ListeningTab audio={audio} />;
  if (tab === "speaking") return <SpeakingTab audio={audio} />;
  return <Explorer audio={audio} />;
}

function Loading() {
  const { t } = useI18n();
  return (
    <p className="muted" role="status">
      {t("common.loading")}
    </p>
  );
}

function PracticeTab({ audio }: { audio: ReturnType<typeof useAudio>["controls"] }) {
  const mistakes = useIpaMistakes("PRONUNCIATION");
  return mistakes.ready ? <PracticeSection mistakes={mistakes.items} audio={audio} /> : <Loading />;
}

function ListeningTab({ audio }: { audio: ReturnType<typeof useAudio>["controls"] }) {
  const mistakes = useIpaMistakes("LISTENING");
  return mistakes.ready ? <ListeningLab mistakes={mistakes.items} audio={audio} /> : <Loading />;
}

function SpeakingTab({ audio }: { audio: ReturnType<typeof useAudio>["controls"] }) {
  const speaking = useIpaMistakes("SPEAKING");
  const grammar = useIpaMistakes("GRAMMAR");
  const recent = useRecentWords();
  if (!speaking.ready || !grammar.ready || !recent.ready) return <Loading />;
  return <SpeakingPractice speaking={speaking.items} grammar={grammar.items} words={recent.words} audio={audio} />;
}
