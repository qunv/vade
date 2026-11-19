import { useEffect, useRef, useState } from "react";
import {
  IPA_FILTERS,
  IPA_GROUPS,
  filterIPASounds,
  ipaGroup,
  ipaSound,
  localizeIPAValue,
  type IpaFilter,
  type IpaSound,
} from "../../../core/ipa/map";
import { Icon } from "../../components/Icon";
import { useI18n } from "../../i18n";
import styles from "../Ipa.module.css";
import type { AudioControls } from "./audio";

const prefersReducedMotion = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;

/** Sound explorer: grouped IPA chart with filters, a focus panel and audio for examples and contrasts. */
export function Explorer({ audio }: { audio: AudioControls }) {
  const { t, locale } = useI18n();
  const [filter, setFilter] = useState<IpaFilter>("all");
  const [soundId, setSoundId] = useState("");
  const selected = soundId ? ipaSound(soundId) : null;
  const filtered = filterIPASounds(filter);
  const focusRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!soundId) return;
    focusRef.current?.scrollIntoView?.({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [soundId]);

  return (
    <section className={styles.explorer} aria-labelledby="ipa-map-title">
      <header className={styles.sectionHead}>
        <div>
          <span className="eyebrow">{t("ipa.mapEyebrow")}</span>
          <h2 id="ipa-map-title">{t("ipa.mapTitle")}</h2>
          <p>{t("ipa.mapCopy")}</p>
        </div>
        <div className={styles.pill}>
          <Icon name="volume" size="sm" />
          <span>{t("ipa.voiceNote", { locale: audio.locale })}</span>
        </div>
      </header>
      <div className={styles.filterRow} role="group" aria-label={t("ipa.filterA11y")}>
        {IPA_FILTERS.map((item) => (
          <button
            key={item}
            type="button"
            className={`${styles.chip} ${filter === item ? styles.chipActive : ""}`}
            aria-pressed={filter === item}
            onClick={() => {
              setFilter(item);
              setSoundId("");
            }}
          >
            {t(`ipa.filter.${item}`)}
          </button>
        ))}
      </div>
      {selected ? <SoundFocus item={selected} audio={audio} focusRef={focusRef} /> : null}
      <div className={styles.groups}>
        {IPA_GROUPS.map((group) => {
          const sounds = filtered.filter((item) => item.groupId === group.id);
          if (!sounds.length) return null;
          return (
            <section key={group.id} className={styles.group} aria-labelledby={`ipa-group-${group.id}`}>
              <header>
                <div>
                  <h3 id={`ipa-group-${group.id}`}>{localizeIPAValue(group.title, locale)}</h3>
                  <p>{localizeIPAValue(group.copy, locale)}</p>
                </div>
                <span>{t("ipa.soundCount", { count: sounds.length })}</span>
              </header>
              <div className={styles.soundGrid}>
                {sounds.map((item) => (
                  <SoundCard key={item.id} item={item} selected={soundId === item.id} onSelect={setSoundId} />
                ))}
              </div>
            </section>
          );
        })}
      </div>
      <p className={styles.chartNote}>
        <Icon name="info" size="sm" />
        <span>{t("ipa.chartNote")}</span>
      </p>
    </section>
  );
}

function SoundCard({
  item,
  selected,
  onSelect,
}: {
  item: IpaSound;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const { t } = useI18n();
  const example = item.examples[0];
  return (
    <button
      type="button"
      className={`${styles.soundCard} ${selected ? styles.soundCardSelected : ""}`}
      aria-label={t("ipa.openSound", { symbol: item.symbol, word: example?.word ?? "" })}
      aria-pressed={selected}
      onClick={() => onSelect(item.id)}
    >
      <strong>{item.symbol}</strong>
      <span className={styles.soundExample}>{example?.word}</span>
      {item.voiced == null ? null : (
        <span className={styles.soundVoice}>{t(item.voiced ? "ipa.voiced" : "ipa.unvoiced")}</span>
      )}
    </button>
  );
}

function SoundFocus({
  item,
  audio,
  focusRef,
}: {
  item: IpaSound;
  audio: AudioControls;
  focusRef: React.RefObject<HTMLElement | null>;
}) {
  const { t, locale } = useI18n();
  const group = ipaGroup(item.groupId);
  const voice = item.voiced == null ? t("ipa.vowelVoice") : t(item.voiced ? "ipa.voiced" : "ipa.unvoiced");
  const first = item.examples[0];
  return (
    <article ref={focusRef} className={styles.focus} aria-labelledby="ipa-focus-title">
      <div className={styles.focusSymbol}>
        <span>{group ? localizeIPAValue(group.title, locale) : "IPA"}</span>
        <strong id="ipa-focus-title">{item.symbol}</strong>
        <small>{voice}</small>
      </div>
      <div className={styles.focusContent}>
        <section className={styles.focusPanel}>
          <span className="eyebrow">{t("ipa.articulation")}</span>
          <h4>{t("ipa.makeTheSound")}</h4>
          <p>{localizeIPAValue(item.cue, locale)}</p>
        </section>
        <section className={styles.focusPanel}>
          <span className="eyebrow">{t("ipa.examples")}</span>
          <h4>{t("ipa.listenInWords")}</h4>
          <div className={styles.exampleList}>
            {item.examples.map((entry) => (
              <button
                key={entry.word}
                type="button"
                className={styles.exampleButton}
                onClick={() => audio.play(entry.word)}
              >
                <Icon name="volume" size="sm" />
                <span>
                  <strong>{entry.word}</strong>
                  <small>{entry.ipa}</small>
                </span>
              </button>
            ))}
          </div>
        </section>
        {item.contrast && first ? (
          <section className={`${styles.focusPanel} ${styles.pairPanel}`}>
            <span className="eyebrow">{t("ipa.minimalPair")}</span>
            <h4>{t("ipa.compareByEar")}</h4>
            <div className={styles.pairGrid}>
              <PairWord symbol={item.symbol} word={first.word} ipa={first.ipa} audio={audio} />
              <PairWord symbol={item.contrast.symbol} word={item.contrast.word} ipa={item.contrast.ipa} audio={audio} />
            </div>
            <p>{localizeIPAValue(item.contrast.note, locale)}</p>
          </section>
        ) : null}
      </div>
    </article>
  );
}

function PairWord({ symbol, word, ipa, audio }: { symbol: string; word: string; ipa: string; audio: AudioControls }) {
  const { t } = useI18n();
  return (
    <button type="button" className={styles.pairWord} onClick={() => audio.play(word)}>
      <span>{symbol}</span>
      <strong>{word}</strong>
      <small>{ipa}</small>
      <Icon name="volume" size="sm" />
      <span className="sr-only">{t("ipa.listenToWord", { word })}</span>
    </button>
  );
}
