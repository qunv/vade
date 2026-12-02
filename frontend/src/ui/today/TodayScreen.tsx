import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { messageKeyFor } from "../../core/api/errors";
import { getHome, getPracticeMistakes, getTodaysReading } from "../../core/api/vade";
import {
  buildDailyFocus,
  completionCoachCards,
  selectCoachReadingPick,
  visibleCoachCards,
  type CoachCard,
} from "../../core/coach/daily-coach";
import { mistakeTargetLabel } from "../../core/coach/mistake-label";
import { webPathFromHash } from "../../core/navigation/legacy-href";
import { buildTodayModel, type TodayMode } from "../../core/today/today-model";
import { SaveWordButton } from "../capture/SaveWordButton";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { useToast } from "../components/Toast";
import { useI18n } from "../i18n";
import { usePlatform } from "../PlatformContext";
import { SessionStatus } from "../screens/SessionStatus";
import { useStudyService } from "../study/useStudyService";
import { renderText } from "../text";
import { WordRow } from "../words/WordRow";
import styles from "./Today.module.css";

/** Today: the next study step, optional practice suggestions and recent words. */
export function TodayScreen() {
  const i18n = useI18n();
  const { t } = i18n;
  const { api } = usePlatform();
  const study = useStudyService();
  const navigate = useNavigate();
  const toast = useToast();
  const [starting, setStarting] = useState(false);

  const home = useQuery({ queryKey: ["home"], queryFn: () => getHome(api) });
  const mistakes = useQuery({ queryKey: ["mistakes", 20], queryFn: () => getPracticeMistakes(api, 20), retry: false });
  const sessionState = useQuery({
    queryKey: ["study-session-state"],
    enabled: Boolean(study),
    networkMode: "always",
    retry: false,
    queryFn: async () => {
      const [session, summary] = await Promise.all([study?.peek() ?? null, study?.summary() ?? null]);
      return { session, summary };
    },
  });
  // Reading is optional and slow: the coach upgrades when it arrives.
  const reading = useQuery({
    queryKey: ["reading-today"],
    queryFn: () => getTodaysReading(api),
    retry: false,
    staleTime: 5 * 60_000,
  });

  const failedQuery = home.isError ? home : sessionState.isError ? sessionState : null;
  if (failedQuery) {
    return (
      <EmptyState
        role="alert"
        title={t(failedQuery === home ? messageKeyFor(failedQuery.error) : "home.sessionLoadError")}
        actions={
          <Button
            variant="primary"
            busyLabel={failedQuery.isFetching ? t("common.loading") : null}
            onClick={() => void failedQuery.refetch()}
          >
            {t("common.tryAgain")}
          </Button>
        }
      />
    );
  }
  if (!home.data || !sessionState.data) return <SessionStatus message={t("common.loading")} />;

  const model = buildTodayModel(home.data, sessionState.data.session, sessionState.data.summary);
  const learningNew = model.mode === "new";
  const time = model.commitment?.minutes
    ? i18n.plural("home.aboutMinutes", model.commitment.minutes, { count: model.commitment.minutes })
    : "";
  const commitment = model.commitment ? renderText(i18n, model.commitment.text, { time }) : null;
  const orbitLink = (
    <Link to="/play?mode=review&source=today" className={styles.gameLink}>
      {t("game.entry")}
    </Link>
  );
  const readingPick = selectCoachReadingPick(reading.data ?? null);
  const plan = buildDailyFocus({
    home: home.data,
    mistakes: mistakes.data ?? [],
    readingPick: readingPick ?? undefined,
    labelForMistake: mistakeTargetLabel,
  });

  async function startStudy() {
    if (!model.primaryAction) return;
    if (!model.primaryAction.startDue) {
      void navigate(model.primaryAction.to);
      return;
    }
    if (!study) return;
    setStarting(true);
    try {
      await study.startDue();
      void navigate("/review");
    } catch (error) {
      setStarting(false);
      toast(t(messageKeyFor(error)), "error");
    }
  }

  return (
    <>
      <header className={styles.head}>
        {learningNew ? null : <span className="eyebrow">{t("home.today")}</span>}
        <h1>{renderText(i18n, model.headline)}</h1>
        {model.mode === "complete" ? <p className="muted">{renderText(i18n, model.supporting)}</p> : null}
      </header>
      <section
        className={`${styles.focus} ${model.primaryAction ? "" : styles.caughtUp} ${learningNew ? styles.learningNew : ""}`}
        data-core-mode={model.mode}
      >
        <div className={styles.focusMain}>
          <div className={styles.focusCopy}>
            {learningNew ? null : <span className="eyebrow">{renderText(i18n, model.focusEyebrow)}</span>}
            <h2>{model.focusTitle ? renderText(i18n, model.focusTitle) : commitment}</h2>
            <p>{renderText(i18n, model.focusCopy)}</p>
            {commitment && !learningNew ? <div className={styles.commitment}>{commitment}</div> : null}
          </div>
          <div className={styles.actions}>
            {model.primaryAction ? (
              <Button
                variant="primary"
                busyLabel={starting ? t("common.opening") : null}
                onClick={() => void startStudy()}
              >
                {renderText(i18n, model.primaryAction.label)}
              </Button>
            ) : null}
            {learningNew ? null : orbitLink}
          </div>
        </div>
        {model.metrics.length ? (
          <div className={styles.numbers} aria-label={t("home.availabilityA11y")}>
            {model.metrics.map((metric) => (
              <span key={metric.label.key}>
                <strong>{metric.value}</strong>
                <small>{renderText(i18n, metric.label)}</small>
              </span>
            ))}
          </div>
        ) : null}
      </section>
      {learningNew ? <div className={styles.secondaryStudy}>{orbitLink}</div> : null}
      <DailyCoach cards={plan} mode={model.mode} />
      <section className={styles.recent}>
        <div className={styles.recentHead}>
          <div>
            <span className="eyebrow">{t("library.title")}</span>
            <h2>{t("library.recentlySaved")}</h2>
          </div>
          <div className={styles.recentActions}>
            <SaveWordButton />
            <Link to="/library">{t("common.seeAll")}</Link>
          </div>
        </div>
        <div className={styles.recentList}>
          {home.data.recent.length ? (
            home.data.recent.slice(0, 2).map((item) => <WordRow key={item.id} item={item} />)
          ) : (
            <div className={styles.recentEmpty}>
              <strong>{t("home.emptyTitle")}</strong>
              <span>{t("home.emptyCopy")}</span>
            </div>
          )}
        </div>
      </section>
    </>
  );
}

function DailyCoach({ cards, mode }: { cards: readonly CoachCard[]; mode: TodayMode }) {
  const i18n = useI18n();
  const { t } = i18n;
  const afterDue = mode === "due";
  const visible = (afterDue ? visibleCoachCards(cards) : completionCoachCards(cards)).slice(0, 2);
  if (!visible.length) return null;
  const optionalOnly = !afterDue;
  const copy = afterDue ? t("coach.afterStudyCopy") : mode === "complete" ? t("coach.completeCopy") : t("coach.copy");
  return (
    <section className={styles.coach} aria-labelledby="daily-coach-title">
      <div className={styles.coachHead}>
        <div>
          <span className="eyebrow">{t(optionalOnly ? "coach.optionalEyebrow" : "coach.eyebrow")}</span>
          <h2 id="daily-coach-title">
            {t(afterDue ? "coach.afterStudyTitle" : mode === "complete" ? "coach.completeTitle" : "coach.title")}
          </h2>
        </div>
        <details className={styles.explain}>
          <summary>{t("coach.explainSummary")}</summary>
          <div>
            <p>{copy}</p>
            <Link to="/mistakes">{t("coach.openSignals")}</Link>
          </div>
        </details>
      </div>
      <ol className={styles.coachList}>
        {visible.map((card, index) => (
          <li key={`${card.kind}-${index}`}>
            <CoachLink card={card} step={optionalOnly ? null : index + 2} />
          </li>
        ))}
      </ol>
    </section>
  );
}

function CoachLink({ card, step }: { card: CoachCard; step: number | null }) {
  const i18n = useI18n();
  const { t } = i18n;
  const className = `${styles.coachCard} ${step === null ? styles.optional : ""} ${card.kind === "reading" ? styles.reading : ""}`;
  const stepBadge = step === null ? null : <span className={styles.step}>{t("coach.step", { step })}</span>;
  if (card.kind === "reading") {
    return (
      <Link className={className} to={webPathFromHash(card.href)}>
        {stepBadge}
        <div>
          <strong>{card.title}</strong>
          <small className={styles.evidence}>{card.source || t("coach.readingPick")}</small>
        </div>
        <span className={styles.coachAction}>{t("coach.read")}</span>
      </Link>
    );
  }
  if (card.kind !== "recovery") return null;
  const reason =
    card.recentWrong > 0
      ? i18n.plural("coach.reasonRecentShort", card.recentWrong, { count: card.recentWrong })
      : t("coach.reasonHistoryShort", { mistakes: card.mistakes, attempts: card.attempts });
  return (
    <Link className={className} to={webPathFromHash(card.href)}>
      {stepBadge}
      <div>
        <span className="eyebrow">{t(`coach.skill.${card.bucket}`)}</span>
        <strong>{card.label}</strong>
        <small className={styles.evidence}>{reason}</small>
      </div>
      <span className={styles.coachAction}>{t("coach.practice")}</span>
    </Link>
  );
}
