import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { messageKeyFor } from "../../core/api/errors";
import { getLearningPreferences, type LearningPreferences } from "../../core/api/vade";
import type { I18n } from "../../core/i18n/types";
import {
  buildReviewPresentation,
  formatNextReviewFeedback,
  formatReviewInterval,
  reviewEmptyMessage,
  type ReviewCard,
  type ReviewPresentation,
  type ReviewSchedulePoint,
} from "../../core/study/review";
import type { StudySessionStatus, StudySummary } from "../../core/study/session";
import brandMarkUrl from "../assets/brand-mark.svg";
import { Button } from "../components/Button";
import { Icon } from "../components/Icon";
import { useI18n } from "../i18n";
import { usePlatform } from "../PlatformContext";
import { MarkedSentence } from "../words/MarkedSentence";
import { SessionStatus } from "../screens/SessionStatus";
import styles from "./Study.module.css";
import { useStudyService } from "./useStudyService";

type Phase =
  | { kind: "loading" }
  | { kind: "card"; card: ReviewCard; presentation: ReviewPresentation }
  | { kind: "empty"; message: string }
  | { kind: "error"; error: unknown; retrySummary: boolean }
  | { kind: "summary"; summary: StudySummary };

interface Feedback {
  message: string;
  tone: "pending" | "success" | "error";
}

const RATINGS = [
  { value: 1, key: "rating.again" },
  { value: 2, key: "rating.hard" },
  { value: 3, key: "rating.good" },
  { value: 4, key: "rating.easy" },
] as const;

const holdReceipt = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ? Promise.resolve()
    : new Promise((resolve) => window.setTimeout(resolve, 220));

/**
 * Focused study (`/review`), ported from extension/chrome/review.js. New cards
 * are shown first (exposure), then recalled; reviews reveal on demand and are
 * rated 1–4. Every interval shown comes from the server.
 */
export function StudyScreen() {
  const i18n = useI18n();
  const { t } = i18n;
  const { api } = usePlatform();
  const study = useStudyService();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [session, setSession] = useState<StudySessionStatus | null>(null);
  const [exposure, setExposure] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [hint, setHint] = useState<{ shown: boolean; used: boolean }>({ shown: false, used: false });
  const [previews, setPreviews] = useState<ReviewSchedulePoint[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [busy, setBusy] = useState(false);
  const preferences = useRef<LearningPreferences | null>(null);
  const startedAt = useRef(0);
  const promptRef = useRef<HTMLHeadingElement>(null);
  const answerRef = useRef<HTMLParagraphElement>(null);
  const errorRef = useRef<HTMLHeadingElement>(null);

  const speak = useCallback((card: ReviewCard) => {
    if (!card.display_text || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(card.display_text);
    utterance.lang =
      card.source_language === "en"
        ? String(preferences.current?.preferred_pronunciation_locale || "en-US")
        : card.source_language || "en-US";
    window.speechSynthesis.speak(utterance);
  }, []);

  const loadCard = useCallback(async () => {
    if (!study) return;
    preferences.current ??= await getLearningPreferences(api).catch(() => ({}));
    const [card, status] = await Promise.all([study.current(), study.status()]);
    setSession(status);
    setSelected(null);
    setFeedback(null);
    if (!card) {
      const summary = await study.summary();
      setPhase(
        summary?.total
          ? { kind: "summary", summary }
          : { kind: "empty", message: reviewEmptyMessage(i18n, status.source, true) },
      );
      return;
    }
    const presentation = buildReviewPresentation(i18n, card);
    const firstExposure = Boolean(card.is_new);
    startedAt.current = performance.now();
    setExposure(firstExposure);
    setRevealed(false);
    // A new card shows its hint as part of the introduction; it is not counted as used.
    setHint({ shown: firstExposure, used: false });
    setPreviews([]);
    setPhase({ kind: "card", card, presentation });
    if (preferences.current?.auto_play_pronunciation && (firstExposure || presentation.canPronounceBeforeReveal))
      speak(card);
    study
      .previews(card.card_id)
      .then(setPreviews)
      .catch(() => undefined); // Previews never block a review.
  }, [study, api, i18n, speak]);

  // Fetch the first card when the service is ready. Later loads happen from event
  // handlers; a language change only re-renders text, it does not reload the card.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async data load; state is set after awaits
    void loadCard().catch((error: unknown) => setPhase({ kind: "error", error, retrySummary: false }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [study]);

  const card = phase.kind === "card" ? phase.card : null;
  const presentation = phase.kind === "card" ? phase.presentation : null;
  const canSpeak =
    Boolean(card?.display_text) && (exposure || revealed || Boolean(presentation?.canPronounceBeforeReveal));

  useLayoutEffect(() => {
    if (revealed && phase.kind === "card") answerRef.current?.focus();
    else if (phase.kind === "card") promptRef.current?.focus();
    else if (phase.kind === "error") errorRef.current?.focus();
  }, [phase, revealed]);

  const loadSummary = useCallback(async () => {
    const summary = await study?.summary();
    setPhase(summary ? { kind: "summary", summary } : { kind: "empty", message: t("review.sessionCompleteMessage") });
  }, [study, t]);

  async function retryLoad(retrySummary: boolean) {
    setBusy(true);
    try {
      await (retrySummary ? loadSummary() : loadCard());
    } catch (error) {
      setPhase({ kind: "error", error, retrySummary });
    } finally {
      setBusy(false);
    }
  }

  const goHome = useCallback(() => {
    void queryClient.invalidateQueries();
    void navigate("/home");
  }, [navigate, queryClient]);

  const revealOrRecall = useCallback(() => {
    if (exposure) {
      setExposure(false);
      setHint({ shown: false, used: false });
      startedAt.current = performance.now();
      return;
    }
    setRevealed(true);
  }, [exposure]);

  const showHint = useCallback(() => setHint({ shown: true, used: true }), []);

  const rate = useCallback(
    async (rating: number) => {
      if (!study || busy) return;
      const durationMs = Math.round(performance.now() - startedAt.current);
      setSelected(rating);
      setFeedback({ message: t("review.savingRating"), tone: "pending" });
      setBusy(true);
      try {
        const result = await study.answer(rating, durationMs, {
          hint_used: hint.used,
          first_exposure: Boolean(card?.is_new),
        });
        setSession(result.session);
        setFeedback(
          result.failed
            ? { message: t("review.answerFailed"), tone: "error" }
            : result.conflict
              ? { message: t("review.reconciled"), tone: "pending" }
              : result.queued
                ? { message: t("review.savedOffline"), tone: "pending" }
                : { message: formatNextReviewFeedback(i18n, result.review, rating), tone: "success" },
        );
        await holdReceipt();
        try {
          await (result.sessionCompleted ? loadSummary() : loadCard());
        } catch (error) {
          setPhase({ kind: "error", error, retrySummary: result.sessionCompleted });
        }
      } catch (error) {
        setSelected(null);
        setFeedback({ message: t(messageKeyFor(error)), tone: "error" });
      } finally {
        setBusy(false);
      }
    },
    [study, busy, hint.used, card, i18n, t, loadCard, loadSummary],
  );

  // Keyboard: Space reveal · H hint · P pronounce · 1–4 rate · Esc home.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || busy) return;
      if (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable='true']"))
        return;
      const key = event.key.toLowerCase();
      if (event.key === "Escape") {
        event.preventDefault();
        goHome();
      } else if (key === "p" && card && canSpeak) {
        event.preventDefault();
        speak(card);
      } else if (key === "h" && card && !revealed && !hint.shown) {
        event.preventDefault();
        showHint();
      } else if (event.code === "Space" && card && !revealed) {
        if (event.target instanceof Element && event.target.closest("button, a[href]")) return;
        event.preventDefault();
        revealOrRecall();
      } else if (/^[1-4]$/.test(event.key) && card && revealed) {
        event.preventDefault();
        void rate(Number(event.key));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, card, canSpeak, revealed, hint.shown, goHome, speak, showHint, revealOrRecall, rate]);

  const progress =
    phase.kind === "summary"
      ? { label: t("review.progress", { current: phase.summary.total, total: phase.summary.total }), percent: 100 }
      : session?.total
        ? {
            label: t("review.progress", { current: session.current, total: session.total }),
            percent: Math.min(100, Math.round((session.index / session.total) * 100)),
          }
        : { label: t("review.zeroCards"), percent: 0 };
  const statusLabel =
    phase.kind === "error"
      ? t("review.sessionLabel")
      : phase.kind === "summary"
        ? t("review.complete")
        : phase.kind === "empty"
          ? t("review.upToDate")
          : phase.kind === "card"
            ? t(card?.is_new && exposure ? "review.newWord" : "review.sessionLabel")
            : t("common.loading");

  return (
    <main className={styles.shell}>
      <header className={styles.topbar}>
        <button
          type="button"
          className={styles.brand}
          onClick={goHome}
          aria-label={t("review.backTodayA11y")}
          aria-keyshortcuts="Escape"
        >
          <img src={brandMarkUrl} alt="" />
          <span className={styles.brandCopy}>
            <strong>Vade</strong>
            <small>{t("brand.focusedStudy")}</small>
          </span>
        </button>
        <div className={styles.sessionState} aria-live="polite">
          <span className={styles.sessionLabel}>{statusLabel}</span>
          <strong className={styles.sessionProgress}>{progress.label}</strong>
        </div>
      </header>
      <div
        className={styles.track}
        role="progressbar"
        aria-label={t("review.progressA11y")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
      >
        <span className={styles.bar} style={{ width: `${progress.percent}%` }} />
      </div>

      {phase.kind === "loading" ? <SessionStatus message={t("common.loading")} /> : null}

      {phase.kind === "error" ? (
        <section className={styles.emptyCard} aria-labelledby="study-load-error">
          <h1 id="study-load-error" ref={errorRef} tabIndex={-1} aria-describedby="study-load-error-detail">
            {t(phase.retrySummary ? "review.summaryLoadError" : "review.cardLoadError")}
          </h1>
          <p id="study-load-error-detail" role="alert">
            {t(messageKeyFor(phase.error))}
          </p>
          <div className={styles.summaryActions}>
            <Button
              variant="primary"
              busyLabel={busy ? t("common.loading") : null}
              onClick={() => void retryLoad(phase.retrySummary)}
            >
              {t("common.tryAgain")}
            </Button>
            <Button onClick={goHome}>{t("review.backToday")}</Button>
          </div>
        </section>
      ) : null}

      {phase.kind === "empty" ? (
        <section className={styles.emptyCard}>
          <div className={styles.emptyCheck} aria-hidden="true">
            <Icon name="check" size="lg" />
          </div>
          <span className="eyebrow">{t("review.emptyEyebrow")}</span>
          <h1>{t("review.emptyTitle")}</h1>
          <p>{phase.message}</p>
          <div className={styles.summaryActions}>
            <Button
              disabled={busy}
              onClick={() =>
                void (async () => {
                  if (!study) return;
                  setBusy(true);
                  try {
                    await study.flush();
                    await study.reset();
                    await loadCard();
                  } catch (error) {
                    setPhase({ kind: "error", error, retrySummary: false });
                  } finally {
                    setBusy(false);
                  }
                })()
              }
            >
              {t("review.checkAgain")}
            </Button>
            <Button variant="primary" onClick={goHome}>
              {t("review.backToday")}
            </Button>
          </div>
        </section>
      ) : null}

      {phase.kind === "summary" ? (
        <Summary
          summary={phase.summary}
          i18n={i18n}
          busy={busy}
          onHome={goHome}
          onMore={() =>
            void (async () => {
              if (!study) return;
              setBusy(true);
              try {
                await study.reset();
                await loadCard();
              } catch (error) {
                setPhase({ kind: "error", error, retrySummary: false });
              } finally {
                setBusy(false);
              }
            })()
          }
        />
      ) : null}

      {card && presentation ? (
        <section className={styles.card} aria-labelledby="study-prompt">
          <div className={styles.cardHead}>
            <div className={styles.meta}>
              <span className="eyebrow">
                {exposure
                  ? t("review.learnPrefix", { mode: modeLabel(i18n, presentation) })
                  : modeLabel(i18n, presentation)}
              </span>
              <span aria-hidden="true">·</span>
              <span>{directionLabel(i18n, card, presentation)}</span>
            </div>
            {exposure ? (
              <span className={styles.badge}>{t("review.newKind", { kind: kindLabel(i18n, presentation) })}</span>
            ) : null}
          </div>

          <div className={styles.promptZone}>
            <h1 id="study-prompt" className={styles.prompt} ref={promptRef} tabIndex={-1}>
              {presentation.prompt}
            </h1>
            {canSpeak ? (
              <button
                type="button"
                className={styles.speak}
                onClick={() => speak(card)}
                aria-label={t("review.pronounceA11y")}
                aria-keyshortcuts="P"
              >
                {card.phonetic ? <span>{card.phonetic}</span> : null}
                <Icon name="volume" size="sm" />
              </button>
            ) : null}
            {hint.shown ? <p className={styles.hint}>{hintText(i18n, card, presentation)}</p> : null}
          </div>

          {exposure || revealed ? (
            <div className={styles.answer}>
              <span className="eyebrow">{answerLabel(i18n, presentation)}</span>
              <p ref={answerRef} tabIndex={revealed ? -1 : undefined}>
                {presentation.answer}
              </p>
              {card.example_sentence || card.example_translation ? (
                <div className={styles.answerContext}>
                  {card.example_sentence ? (
                    <p className={styles.example}>
                      <MarkedSentence text={card.example_sentence} term={card.display_text} />
                    </p>
                  ) : null}
                  {card.example_translation ? (
                    <p className={`${styles.example} ${styles.translation}`}>{card.example_translation}</p>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {!revealed ? (
            <div className={styles.recallActions}>
              <Button disabled={busy || hint.shown} onClick={showHint} aria-keyshortcuts="H">
                {t("review.hint")} <kbd aria-hidden="true">H</kbd>
              </Button>
              <Button variant="primary" block disabled={busy} onClick={revealOrRecall} aria-keyshortcuts="Space">
                {t(exposure ? "review.tryRecall" : "review.revealAnswer")} <kbd aria-hidden="true">Space</kbd>
              </Button>
            </div>
          ) : (
            <div className={styles.ratings}>
              <div className={styles.ratingHead}>
                <p>{t("review.ratingPrompt")}</p>
                <span aria-hidden="true">1–4</span>
              </div>
              <div
                className={`${styles.ratingGrid} ${selected ? styles.hasSelection : ""}`}
                role="group"
                aria-label={t("review.ratingPrompt")}
              >
                {RATINGS.map((rating) => {
                  const preview = previews.find((item) => item.rating === rating.value);
                  return (
                    <button
                      key={rating.value}
                      type="button"
                      className={`${styles.rating} ${selected === rating.value ? styles.selected : ""}`}
                      disabled={busy}
                      aria-keyshortcuts={String(rating.value)}
                      onClick={() => void rate(rating.value)}
                    >
                      <span className={styles.ratingCopy}>
                        <strong>{t(rating.key)}</strong>
                        <small>
                          {preview ? t("review.ratingDue", { interval: formatReviewInterval(i18n, preview) }) : "—"}
                        </small>
                      </span>
                      <kbd aria-hidden="true">{rating.value}</kbd>
                    </button>
                  );
                })}
              </div>
              {feedback ? (
                <div className={`${styles.feedback} ${styles[feedback.tone]}`} role="status" aria-live="polite">
                  <Icon
                    name={feedback.tone === "error" ? "info" : feedback.tone === "pending" ? "review" : "check"}
                    size="sm"
                  />
                  <span>{feedback.message}</span>
                </div>
              ) : null}
            </div>
          )}
        </section>
      ) : null}

      <footer className={styles.footer}>
        <span>{t("review.shortcuts")}</span>
      </footer>
    </main>
  );
}

function Summary({
  summary,
  i18n,
  busy,
  onHome,
  onMore,
}: {
  summary: StudySummary;
  i18n: I18n;
  busy: boolean;
  onHome: () => void;
  onMore: () => void;
}) {
  const { t } = i18n;
  const seconds = Math.round((summary.durationMs || 0) / 1000);
  const duration =
    seconds < 60
      ? t("time.secondsShort", { value: i18n.formatNumber(seconds) })
      : t("time.durationMinutesSeconds", {
          minutes: i18n.formatNumber(Math.floor(seconds / 60)),
          seconds: i18n.formatNumber(seconds % 60),
        });
  const line = t("review.summaryLine", {
    cards: i18n.plural("review.summary.cardsCompleted", summary.total),
    newPart: summary.newIntroduced ? ` · ${t("review.summaryNew", { count: summary.newIntroduced })}` : "",
    hintPart: summary.hintsUsed ? ` · ${t("review.summaryHints", { count: summary.hintsUsed })}` : "",
    duration,
  });
  const stats = [
    [summary.again, "rating.again"],
    [summary.hard, "rating.hard"],
    [summary.good, "rating.good"],
    [summary.easy, "rating.easy"],
  ] as const;
  return (
    <section className={styles.emptyCard} aria-labelledby="summary-title">
      <div className={styles.emptyCheck} aria-hidden="true">
        <Icon name="check" size="lg" />
      </div>
      <span className="eyebrow">{t("review.summaryEyebrow")}</span>
      <h1 id="summary-title">{t("review.summaryTitle")}</h1>
      <p>{line}</p>
      <div className={styles.summaryGrid}>
        {stats.map(([value, key]) => (
          <div key={key}>
            <strong>{value || 0}</strong>
            <small>{t(key)}</small>
          </div>
        ))}
      </div>
      <div className={styles.summaryActions}>
        <Button disabled={busy} onClick={onMore}>
          {t("review.studyMore")}
        </Button>
        <Button variant="primary" onClick={onHome} autoFocus>
          {t("review.backToday")}
        </Button>
      </div>
    </section>
  );
}

function modeLabel(i18n: I18n, presentation: ReviewPresentation): string {
  if (presentation.type === "RECALL_TERM") return i18n.t("review.modeRecallTerm");
  if (presentation.type === "CLOZE") return i18n.t("review.modeCloze");
  return i18n.t("review.modeRecallMeaning");
}

function kindLabel(i18n: I18n, presentation: ReviewPresentation): string {
  if (presentation.type === "RECALL_TERM") return i18n.t("review.cardProductive");
  if (presentation.type === "CLOZE") return i18n.t("review.cardCloze");
  return i18n.t("review.cardMeaning");
}

function answerLabel(i18n: I18n, presentation: ReviewPresentation): string {
  if (presentation.type === "RECALL_TERM") return i18n.t("review.answerEnglishTerm");
  if (presentation.type === "CLOZE") return i18n.t("review.answerMissingTerm");
  return i18n.t("review.answerMeaningLabel");
}

function directionLabel(i18n: I18n, card: ReviewCard, presentation: ReviewPresentation): string {
  const source = String(card.source_language || "").toUpperCase();
  const target = String(card.translation_language || "").toUpperCase();
  if (presentation.direction === "reverse") return `${target} → ${source}`;
  if (presentation.direction === "context") return i18n.t("review.directionContext", { source });
  return `${source} → ${target}`;
}

/** Hints never reveal the answer: part of speech first, then type-specific guidance. */
function hintText(i18n: I18n, card: ReviewCard, presentation: ReviewPresentation): string {
  const partOfSpeech = String(card.part_of_speech || "").trim();
  if (partOfSpeech) return partOfSpeech;
  if (presentation.type === "RECALL_TERM") return i18n.t("review.hintRecallTerm");
  if (presentation.type === "CLOZE") return i18n.t("review.hintCloze");
  const context = String(card.context_sentence || "").trim();
  return context || i18n.t("review.hintMeaning");
}
