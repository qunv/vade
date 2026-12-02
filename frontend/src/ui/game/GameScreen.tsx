import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { messageKeyFor } from "../../core/api/errors";
import { getLearningPreferences } from "../../core/api/vade";
import { finalRating, practiceCorrect, type FlightTarget, type GameItem, type GameResult } from "../../core/game/game";
import type { GameService, WaveReceipt } from "../../core/game/game-service";
import { useAuthState } from "../auth";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Icon } from "../components/Icon";
import { useI18n } from "../i18n";
import { usePlatform } from "../PlatformContext";
import { SessionStatus } from "../screens/SessionStatus";
import { FlightPage, GameFrame } from "./GameFrame";
import { LaunchMenu } from "./LaunchMenu";
import { trainingWave } from "./training-wave";
import { Flight } from "./Flight";
import { MarginRow } from "./MarginRow";
import { useGameService } from "./useGameService";
import styles from "./Game.module.css";

interface Draft {
  version: 1;
  phase: "brief" | "flight" | "margin" | "stop" | "summary";
  waves: GameItem[][];
  index: number;
  results: GameResult[];
  target?: { state: FlightTarget; durationMs: number };
  receipts: WaveReceipt[];
  practiceAnswers: number;
  remaining: string[];
}

export function GameScreen() {
  const service = useGameService();
  const auth = useAuthState();
  const { t } = useI18n();
  const [training, setTraining] = useState(false);
  const [trainingScore, setTrainingScore] = useState<number | null>(null);
  const score = useRef(0);
  function startTraining() {
    score.current = 0;
    setTrainingScore(null);
    setTraining(true);
  }
  function endTraining() {
    setTrainingScore(score.current);
    setTraining(false);
  }
  const touchOnly = window.matchMedia("(pointer: coarse)").matches && !window.matchMedia("(any-pointer: fine)").matches;
  if (training)
    return (
      <FlightPage>
        <Flight
          training
          items={trainingWave}
          waveNumber={1}
          waveCount={1}
          onResult={(result) => {
            score.current +=
              result.outcome === "correct" ? 100 : ["assisted", "slip"].includes(result.outcome) ? 50 : 0;
          }}
          onFinish={endTraining}
          onExit={endTraining}
        />
      </FlightPage>
    );
  const tryFlight = (
    <Button variant="primary" onClick={startTraining}>
      {t("game.training")}
    </Button>
  );
  if (trainingScore !== null)
    return (
      <LaunchMenu>
        <h2>{t("game.trainingResult", { score: trainingScore })}</h2>
        <div className={styles.controls}>
          {tryFlight}
          <Button variant="text" onClick={() => setTrainingScore(null)}>
            {t("game.menu")}
          </Button>
        </div>
      </LaunchMenu>
    );
  if (touchOnly)
    return (
      <LaunchMenu>
        <h2>{t("game.practiceTitle")}</h2>
        <p>{t("game.trainingIntro")}</p>
        <div className={styles.controls}>
          {tryFlight}
          <Link to="/review">{t("game.cards")}</Link>
        </div>
      </LaunchMenu>
    );
  return service && auth.status === "signedIn" ? (
    <GameSession key={auth.user.id} service={service} userId={auth.user.id} startTraining={startTraining} />
  ) : (
    <GameFrame>
      <SessionStatus />
    </GameFrame>
  );
}

function GameSession({
  service,
  userId,
  startTraining,
}: {
  service: GameService;
  userId: string;
  startTraining: () => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const { api } = usePlatform();
  const preferences = useQuery({
    queryKey: ["game-learning-preferences", userId],
    queryFn: () => getLearningPreferences(api),
    retry: false,
  });
  const cache = useQueryClient();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Draft | null>(null);
  const current = useRef<Draft | null>(null);
  const writes = useRef(Promise.resolve());
  const [resume, setResume] = useState(false);
  const [graded, setGraded] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const resultHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    resultHeading.current?.focus();
  }, [draft?.phase]);

  useEffect(() => {
    let active = true;
    async function load() {
      const stored = await service.readDraft<Draft>();
      const saved = stored?.version === 1 && stored.waves?.[stored.index] ? stored : null;
      const snapshot: Draft = saved ?? {
        version: 1,
        phase: "brief",
        index: 0,
        waves: await service.loadWaves(),
        results: [],
        receipts: [],
        practiceAnswers: 0,
        remaining: [],
      };
      if (active) {
        current.current = snapshot;
        setResume(snapshot.phase === "flight");
        setDraft(snapshot);
      }
    }
    void load().catch((e) => {
      if (active) setError(messageKeyFor(e));
    });
    return () => {
      active = false;
    };
  }, [service, attempt]);

  function update(next: Draft) {
    current.current = next;
    setDraft(next);
    writes.current = writes.current.catch(() => undefined).then(() => service.writeDraft(next));
    void writes.current.catch((e) => setError(messageKeyFor(e)));
  }

  function run(action: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    void action()
      .catch((e) => setError(messageKeyFor(e)))
      .finally(() => {
        locked.current = false;
        setBusy(false);
      });
  }

  function leave(path: string) {
    run(async () => {
      await writes.current;
      await service.clearDraft();
      await navigate(path);
    });
  }

  function record(result: GameResult) {
    const snap = current.current;
    if (snap?.phase !== "flight" && snap?.phase !== "margin") return;
    const results = snap.results.filter((r) => r.itemId !== result.itemId);
    update({ ...snap, results: [...results, result], target: undefined });
  }

  function persistTarget(state: FlightTarget, durationMs: number) {
    const snap = current.current;
    if (snap?.phase === "flight") update({ ...snap, target: { state, durationMs } });
  }

  function land() {
    const snap = current.current;
    if (snap?.phase !== "flight") return;
    const wave = snap.waves[snap.index];
    const hasRecall = wave?.some(
      (item) => item.promptKind !== "intro" && snap.results.some((result) => result.itemId === item.id),
    );
    update({ ...snap, target: undefined, phase: hasRecall ? "margin" : "summary" });
  }

  function save() {
    const items = draft?.waves[draft.index];
    if (!draft || !items) return;
    run(async () => {
      await writes.current;
      const receipt = await service.saveWave(items, draft.results);
      const remaining = new Set(draft.remaining);
      let practiced = 0;
      for (const item of items) {
        const result = draft.results.find((r) => r.itemId === item.id);
        if (result && practiceCorrect(item, result) !== null) practiced++;
        if (item.grading !== "new" && item.cardId && (!result || finalRating(item, result) === null))
          remaining.add(item.cardId);
      }
      update({
        ...draft,
        results: [],
        receipts: [...draft.receipts, receipt],
        practiceAnswers: draft.practiceAnswers + practiced,
        remaining: [...remaining],
        phase: draft.index + 1 === draft.waves.length || draft.results.length < items.length ? "summary" : "stop",
      });
      await writes.current;
      await Promise.all(
        ["home", "mistakes", "study-session-state", "library", "vocabulary", "progress"].map((key) =>
          cache.invalidateQueries({ queryKey: [key] }),
        ),
      );
    });
  }

  const items = draft?.waves[draft.index] ?? [];
  const problem = error && (
    <p role="alert" className={styles.error}>
      {t(error)}
    </p>
  );
  if (!draft)
    return (
      <GameFrame>
        {error ? (
          <Card className={styles.sheet} padded={false}>
            {problem}
            <div className={styles.controls}>
              <Button
                variant="primary"
                onClick={() => {
                  setError("");
                  setAttempt((n) => n + 1);
                }}
              >
                {t("common.tryAgain")}
              </Button>
              <Button variant="text" onClick={startTraining}>
                {t("game.training")}
              </Button>
            </div>
          </Card>
        ) : (
          <SessionStatus message={t("common.loading")} />
        )}
      </GameFrame>
    );

  if (draft.phase === "flight" && !resume) {
    return (
      <FlightPage>
        {problem}
        <Flight
          key={draft.index}
          items={items}
          initialResults={draft.results}
          initialTarget={draft.target?.state}
          initialDurationMs={draft.target?.durationMs}
          onTargetChange={persistTarget}
          waveNumber={draft.index + 1}
          waveCount={draft.waves.length}
          onResult={record}
          onFinish={land}
          onExit={land}
          autoPronounce={preferences.data?.auto_play_pronunciation ?? false}
          pronunciationLocale={preferences.data?.preferred_pronunciation_locale}
        />
      </FlightPage>
    );
  }
  const brief = draft.phase === "brief" || resume;
  const finished = draft.phase === "summary";
  const margin = draft.phase === "margin";
  const total = (key: "applied" | "introduced" | "pending" | "failed" | "conflicts" | "practiceFailed") =>
    draft.receipts.reduce((n, r) => n + (r[key] ?? 0), 0);
  const due = draft.receipts
    .flatMap((r) => r.dueDates)
    .filter((v) => Number.isFinite(Date.parse(v)))
    .sort((a, b) => Date.parse(a) - Date.parse(b))[0];
  const eligible = items.filter((i) => i.grading === "fsrs-full").length;
  const newCards = items.filter((i) => i.grading === "new").length;
  function start() {
    if (!draft) return;
    if (resume) {
      setResume(false);
      return;
    }
    update({
      ...draft,
      phase: "flight",
      waves: graded
        ? draft.waves
        : draft.waves.map((w) =>
            w.map((i) => ({ ...i, grading: "practice", cardId: i.grading === "new" ? undefined : i.cardId })),
          ),
    });
  }
  if (brief)
    return (
      <LaunchMenu>
        <h2>{t("game.practiceTitle")}</h2>
        <p>{t(resume ? "game.resumeCopy" : items.length ? "game.brief" : "game.trainingIntro")}</p>
        {!!items.length && (
          <>
            <p className={styles.menuStats}>{i18n.plural("game.targets", items.length, { count: items.length })}</p>
            <div className={styles.schedule}>
              {!resume && eligible + newCards > 0 && (
                <label className={styles.scheduleToggle}>
                  <input type="checkbox" checked={graded} onChange={(e) => setGraded(e.target.checked)} />
                  {t("game.practiceToggle")}
                </label>
              )}
              <p className={styles.menuStats}>
                {graded && eligible + newCards > 0
                  ? [
                      eligible ? i18n.plural("game.dueCards", eligible, { count: eligible }) : "",
                      newCards ? i18n.plural("game.newCards", newCards, { count: newCards }) : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : t("game.practiceOnly")}
              </p>
            </div>
          </>
        )}
        <div className={styles.controls}>
          {!!items.length && (
            <Button variant="primary" onClick={start}>
              {t(resume ? "game.resume" : "game.start")}
            </Button>
          )}
          <Button variant={items.length ? "text" : "primary"} onClick={startTraining}>
            {t("game.training")}
          </Button>
          <Link to={items.length ? "/review" : "/library"}>{t(items.length ? "game.cards" : "game.library")}</Link>
        </div>
        {problem}
      </LaunchMenu>
    );
  const resultsPage = (
    <div className={styles.page}>
      {margin && (
        <Link className={styles.back} to="/home">
          <Icon name="arrow-left" />
          {t("game.home")}
        </Link>
      )}
      <Card className={styles.sheet} padded={false}>
        {!finished && (
          <p className="eyebrow">{t("game.wave", { number: draft.index + 1, total: draft.waves.length })}</p>
        )}
        <h2 ref={resultHeading} tabIndex={-1}>
          {t(margin ? "game.margin" : finished ? "game.summary" : "game.stopTitle")}
        </h2>
        {problem}
        {margin && (
          <>
            <p>{t("game.marginIntro")}</p>
            <ul className={styles.rows}>
              {items.map((item) => {
                if (item.promptKind === "intro") return null;
                const result = draft.results.find((r) => r.itemId === item.id);
                return (
                  result && <MarginRow key={item.id} item={item} result={result} onChange={record} disabled={busy} />
                );
              })}
            </ul>
            <div className={styles.controls}>
              <Button variant="primary" disabled={busy} onClick={save}>
                {t("game.save")}
              </Button>
              <Button
                variant="text"
                disabled={busy}
                onClick={() => update({ ...draft, results: [], phase: "summary" })}
              >
                {t("game.discard")}
              </Button>
            </div>
          </>
        )}
        {!margin && (
          <>
            <div className={styles.counts} data-tone={total("applied") > 0 ? "success" : undefined}>
              <p>
                {total("introduced") > 0
                  ? t("game.appliedIncludingNew", { count: total("applied"), introduced: total("introduced") })
                  : t("game.applied", { count: total("applied") })}
              </p>
              {due && <p className={styles.nextReview}>{t("game.due", { date: i18n.formatDate(due) })}</p>}
            </div>
            {draft.practiceAnswers > 0 && <p>{t("game.practiceCount", { count: draft.practiceAnswers })}</p>}
            {(["pending", "failed", "conflicts", "practiceFailed"] as const).map((key) => {
              const count = total(key);
              return (
                count > 0 && (
                  <p
                    key={key}
                    className={styles.status}
                    data-tone={key === "pending" || key === "conflicts" ? "warning" : "error"}
                  >
                    {t("game." + key, { count })}
                  </p>
                )
              );
            })}
            <div className={styles.controls}>
              {!finished && draft.index + 1 < draft.waves.length && (
                <Button
                  variant="primary"
                  onClick={() => update({ ...draft, index: draft.index + 1, phase: "flight", results: [] })}
                >
                  {t("game.next")}
                </Button>
              )}
              {!finished && <Button onClick={() => update({ ...draft, phase: "summary" })}>{t("game.stop")}</Button>}
              {finished && draft.remaining.length > 0 && (
                <Button
                  variant="primary"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const count = await service.startStudy(draft.remaining);
                      if (!count) {
                        update({ ...draft, remaining: [] });
                        setError("game.gone");
                        return;
                      }
                      await writes.current;
                      await service.clearDraft();
                      await navigate("/review");
                    })
                  }
                >
                  {t("game.flip", { count: draft.remaining.length })}
                </Button>
              )}
              {finished && (
                <Button
                  variant={draft.remaining.length ? "secondary" : "primary"}
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await writes.current;
                      await service.clearDraft();
                      setDraft(null);
                      setAttempt((n) => n + 1);
                    })
                  }
                >
                  {t("game.replay")}
                </Button>
              )}
              {finished && (
                <Button disabled={busy} onClick={() => leave("/home")}>
                  {t("game.home")}
                </Button>
              )}
            </div>
          </>
        )}
      </Card>
    </div>
  );
  return <GameFrame>{resultsPage}</GameFrame>;
}
