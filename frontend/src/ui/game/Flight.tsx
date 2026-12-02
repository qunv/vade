import { useEffect, useEffectEvent, useRef, useState, type CSSProperties } from "react";
import {
  deleteInput,
  escapeTarget,
  finishResult,
  giveUpTarget,
  hintTarget,
  markIme,
  startTarget,
  typeLetter,
  type FlightTarget,
  type GameItem,
  type GameResult,
} from "../../core/game/game";
import { Button } from "../components/Button";
import { Icon } from "../components/Icon";
import { useI18n } from "../i18n";
import { useGameMotion } from "./useGameMotion";
import { createPlasma } from "./plasma";
import { playFlightSound } from "./flight-sound";
import { flightCopy } from "./flight-copy";
import styles from "./Flight.module.css";
import { FlightScenery, Spacecraft } from "./FlightScenery";

type Props = {
  items: readonly GameItem[];
  training?: boolean;
  initialResults?: readonly GameResult[];
  initialTarget?: FlightTarget;
  initialDurationMs?: number;
  onTargetChange?: (target: FlightTarget, durationMs: number) => void;
  waveNumber: number;
  waveCount: number;
  onResult: (result: GameResult) => void;
  onFinish: () => void;
  onExit: () => void;
  autoPronounce?: boolean;
  pronunciationLocale?: string;
};
function hit(result: GameResult) {
  return result.outcome === "correct" || result.outcome === "slip" || result.outcome === "assisted";
}

export function Flight({
  items: sourceItems,
  training = false,
  initialResults = [],
  initialTarget,
  initialDurationMs = 0,
  onTargetChange,
  waveNumber,
  waveCount,
  onResult,
  onFinish,
  onExit,
  autoPronounce,
  pronunciationLocale = "en-US",
}: Props) {
  const { locale } = useI18n();
  const c = flightCopy[locale];
  const { enabled } = useGameMotion();
  const still = !enabled;
  const [items, setItems] = useState(sourceItems);
  const effectsCanvas = useRef<HTMLCanvasElement>(null);
  const effects = useRef<ReturnType<typeof createPlasma> | null>(null);
  useEffect(() => {
    const canvas = effectsCanvas.current;
    if (!canvas) return;
    effects.current = createPlasma(canvas);
    return () => {
      effects.current?.clear();
      effects.current = null;
    };
  }, []);
  useEffect(() => {
    if (still) effects.current?.clear();
  }, [still]);
  const [results, setResults] = useState<readonly GameResult[]>(initialResults);
  const [target, setTarget] = useState(() => {
    const item = items[initialResults.length];
    if (!item) return null;
    return initialTarget && initialTarget.item.id === item.id && !initialTarget.outcome
      ? { ...initialTarget, item, quietUntil: 0 }
      : startTarget(item);
  });
  const live = useRef(target);
  const [paused, setPaused] = useState(false);

  const plane = useRef<HTMLDivElement>(null);
  const muzzle = useRef<HTMLSpanElement>(null);
  const [sound, setSound] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const flight = useRef<HTMLElement>(null);
  const resumeButton = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const composing = useRef(false);
  const finished = useRef(false);
  const depths = useRef(new Map<string, number>());
  const clock = useRef({
    progress: 0.12,
    gap: 0.4,
    activeMs: initialDurationMs,
    lastShot: -Infinity,
    stampMs: 0,
    revealHoldMs: 0,
  });
  const done = Boolean(target?.outcome);
  const index = done ? results.length - 1 : results.length;
  const practiceWave = items.every((item) => item.grading !== "fsrs-full");
  const visible = items.slice(index, index + (practiceWave && !training ? 4 : 3));
  const fallMs = Math.max(practiceWave ? 11000 : 22000, ...items.map((item) => item.term.length * 750));
  const term = target?.item.term ?? "";

  useEffect(
    () => () => {
      if (audio.current) void audio.current.close();
    },
    [],
  );
  async function toggleSound() {
    input.current?.focus();
    if (sound) setSound(false);
    else {
      try {
        audio.current ??= new AudioContext();
        await audio.current.resume();
        setSound(true);
      } catch {
        setSound(false);
      }
    }
  }

  function update(next: FlightTarget) {
    const previous = live.current;
    if (!previous || previous.outcome || previous === next) return;
    live.current = next;
    setTarget(next);
    if (!previous.copying && next.copying) clock.current.revealHoldMs = 1300;
    if (!next.outcome) {
      onTargetChange?.(next, clock.current.activeMs);
      return;
    }
    const result = finishResult(next, Math.round(clock.current.activeMs));
    setResults((old) => [...old, result]);
    onResult(result);
    if (autoPronounce && hit(result) && "speechSynthesis" in window) {
      const utterance = new SpeechSynthesisUtterance(next.item.term);
      utterance.lang = pronunciationLocale;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utterance);
    }
  }

  function exitWave() {
    if (live.current?.copying && !live.current.outcome) update(escapeTarget(live.current));
    onExit();
  }

  function shoot(key: string) {
    let current = live.current;
    if (paused || !current || current.outcome) return;
    if (training && current.filled === 0 && !current.copying && !current.misses.length) {
      const choice = visible.slice(0, 3).find((item) => item.term[0] === key.toLowerCase());
      if (choice && choice !== current.item) {
        const ordered = [...items];
        const selected = ordered.indexOf(choice);
        [ordered[index], ordered[selected]] = [choice, current.item];
        setItems(ordered);
        current = startTarget(choice);
        live.current = current;
      }
    }
    const time = performance.now();
    const next = typeLetter(current, key, time);
    const wrong = next.misses.length > current.misses.length;
    clock.current.lastShot = time;
    const fired = wrong || next.filled > current.filled;
    const complete = Boolean(next.outcome && next.outcome !== "revealed");
    if (fired && sound && audio.current) playFlightSound(audio.current, wrong, complete);
    if (!still && fired) {
      const enemy = stage.current
        ?.querySelector(`[data-item="${CSS.escape(current.item.id)}"] [data-hull]`)
        ?.getBoundingClientRect();
      const bounds = stage.current?.getBoundingClientRect();
      const nose = muzzle.current?.getBoundingClientRect();
      if (enemy && bounds && nose) {
        const from = { x: nose.left - bounds.left, y: nose.top - bounds.top };
        const to = {
          x: enemy.left + enemy.width * (wrong ? 1 : 0.5) - bounds.left,
          y: enemy.top + enemy.height * 0.6 - bounds.top,
        };
        effects.current?.fire(from, to, wrong, complete);
      }
    }
    update(next);
  }
  const handleLetter = useEffectEvent(shoot);
  const handleIme = useEffectEvent(() => {
    if (!paused && live.current) update(markIme(live.current));
  });
  const handleDelete = useEffectEvent(() => {
    if (!paused && live.current) update(deleteInput(live.current, performance.now()));
  });
  // Native beforeinput supplies inputType (including IME replacement and deletion).
  // A committed composition may be followed by another insertion of the same text.
  useEffect(() => {
    const node = input.current;
    const arena = flight.current;
    if (!node || !arena) return;
    let committed = "";
    let committedAt = -Infinity;
    function sync() {
      const current = live.current;
      if (node && current) node.value = current.item.term.slice(0, current.filled);
    }
    function begin() {
      composing.current = true;
      handleIme();
    }
    function end(event: CompositionEvent) {
      composing.current = false;
      committed = event.data ?? "";
      committedAt = performance.now();
      for (const key of committed) handleLetter(key);
      sync();
    }
    function before(event: InputEvent) {
      if (composing.current || event.isComposing || event.inputType === "insertCompositionText") return;
      event.preventDefault();
      const text = event.data ?? "";
      if (event.inputType.startsWith("delete")) handleDelete();
      else if (event.inputType === "insertText" || event.inputType === "insertFromComposition") {
        const repeat = text === committed && performance.now() - committedAt < 35;
        committed = "";
        if (!repeat) {
          const keys = Array.from(text);
          // Some webviews commit a word in one insertText. Record assisted input
          // on scheduled cards before processing it so autocomplete cannot earn a grade.
          if (keys.length > 1 && live.current?.item.grading === "fsrs-full") handleIme();
          for (const key of keys) handleLetter(key);
        }
      }
      sync();
    }
    function physicalKey(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.isComposing ||
        event.keyCode === 229 ||
        composing.current
      )
        return;
      if (!/^[a-z0-9]$/i.test(event.key) || !node || node.closest("[hidden]")) return;
      if (
        event.target instanceof HTMLSelectElement ||
        (event.target instanceof HTMLInputElement && event.target !== node)
      )
        return;
      event.preventDefault();
      handleLetter(event.key);
      sync();
    }
    sync();
    arena.addEventListener("keydown", physicalKey);
    node.addEventListener("beforeinput", before);
    node.addEventListener("compositionstart", begin);
    node.addEventListener("compositionend", end);
    return () => {
      arena.removeEventListener("keydown", physicalKey);
      node.removeEventListener("beforeinput", before);
      node.removeEventListener("compositionstart", begin);
      node.removeEventListener("compositionend", end);
    };
  }, []);

  useEffect(() => {
    const arena = flight.current;
    const blur = () => setPaused(true);
    const visibility = () => {
      if (document.hidden) blur();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !event.isComposing && !document.fullscreenElement) {
        event.preventDefault();
        setPaused(true);
      }
    };
    window.addEventListener("blur", blur);
    arena?.addEventListener("keydown", escape);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("blur", blur);
      arena?.removeEventListener("keydown", escape);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);

  useEffect(() => {
    if (paused) resumeButton.current?.focus();
    else input.current?.focus();
  }, [paused]);

  const tick = useEffectEvent((dt: number, now: number) => {
    effects.current?.frame(dt / 1000);
    const current = live.current;
    if (!current) {
      if (!finished.current) {
        finished.current = true;
        onFinish();
      }
      return;
    }
    const t = clock.current;
    if (current.outcome) {
      t.stampMs += dt;
      if (t.stampMs >= 900) {
        const next = items[results.length];
        t.progress = Math.max(0.12, t.progress - t.gap);
        t.stampMs = 0;
        t.activeMs = 0;
        t.lastShot = -Infinity;
        t.revealHoldMs = 0;
        live.current = next ? startTarget(next) : null;
        setTarget(live.current);

        if (input.current) input.current.value = "";
      }
      return;
    }
    t.activeMs += dt;
    if (still) return;
    if (t.revealHoldMs > 0) {
      t.revealHoldMs -= dt;
      return;
    }
    const field = stage.current;
    if (!field) return;
    const contacts = field.querySelectorAll<HTMLElement>("[data-contact]");
    const tallest = Math.max(0, ...Array.from(contacts, (contact) => contact.offsetHeight));
    const travel = Math.max(1, field.clientHeight - tallest - 100);
    t.gap = Math.max(0.32, (tallest + 20) / travel);
    const typingSpeed = practiceWave ? 0.6 : 0.35;
    const step = (dt * (now - t.lastShot < 2500 ? typingSpeed : 1)) / fallMs;
    t.progress += step;
    let reachedShip = t.progress >= 1;
    contacts.forEach((contact, i) => {
      let position = t.progress - i * t.gap;
      if (training) {
        const id = contact.dataset.item ?? "";
        const previous = depths.current.get(id) ?? (index === 0 ? 0.36 - i * 0.13 : -0.08);
        position = previous + step;
        if (i === 0) reachedShip = position >= 1;
        else position = Math.min(0.82, position);
        depths.current.set(id, position);
      }
      const lane = Number(contact.dataset.lane ?? 50);
      const depth = Math.max(0, position);
      const drift = (50 - lane) * Math.min(0.75, depth) + 2.5 * Math.sin(depth * 5 + lane);
      contact.style.left = lane + drift + "%";
      contact.style.setProperty("--drop", Math.max(0, position * travel) + "px");
      contact.dataset.inbound = String(position < 0);
      contact.style.visibility = position >= 0 || i <= 2 ? "visible" : "hidden";
    });
    const aim = field.querySelector('[data-active="true"] [data-hull]')?.getBoundingClientRect();
    if (aim && plane.current) {
      const bounds = field.getBoundingClientRect();
      const tilt = Math.atan2(
        aim.left + aim.width / 2 - bounds.left - bounds.width / 2,
        Math.max(20, bounds.bottom - 52 - aim.top - aim.height / 2),
      );
      plane.current.style.setProperty("--tilt", tilt + "rad");
    }
    if (reachedShip) update(escapeTarget(current));
  });

  useEffect(() => {
    if (paused) return;
    let previous = performance.now();
    let frame = 0;
    function paint(now: number) {
      tick(Math.min(150, Math.max(0, now - previous)), now);
      previous = now;
      frame = requestAnimationFrame(paint);
    }
    frame = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(frame);
  }, [paused]);

  const miss = target?.misses.at(-1);
  const score = results.reduce(
    (total, result) => total + (result.outcome === "correct" ? 100 : hit(result) ? 50 : 0),
    0,
  );
  const result = done ? results.at(-1) : undefined;
  return (
    <section ref={flight} className={styles.flight} data-orbit-flight="" data-paused={paused} aria-label={c.wave}>
      <div className={styles.console}>
        <header className={styles.hud}>
          <div className={styles.progress}>
            <strong>
              {c.wave} {waveNumber}/{waveCount}
            </strong>
            <span>
              {c.target} {Math.min(index + 1, items.length)}/{items.length}
            </span>
            <span>{target?.item.grading === "fsrs-full" && !target.imeAffected ? c.grade : c.practice}</span>
            <span className={styles.score}>
              {score} {c.points}
            </span>
          </div>
          <div className={styles.hudActions}>
            <Button
              className={styles.hudIcon}
              title={c.sound}
              aria-label={c.sound}
              aria-pressed={sound}
              onClick={toggleSound}
              disabled={paused || !window.AudioContext}
            >
              <Icon name="volume" />
            </Button>
            <Button
              className={styles.hudIcon}
              title={c.pause}
              aria-label={c.pause}
              onClick={() => setPaused(true)}
              disabled={paused}
            >
              <Icon name="pause" />
            </Button>
            <Button variant="text" onClick={exitWave} disabled={paused}>
              {c.exit}
            </Button>
          </div>
        </header>
        <ol className={styles.tabs} aria-label={c.progress}>
          {items.map((item, i) => {
            const r = results[i];
            const state = !r
              ? i === index
                ? "active"
                : "waiting"
              : hit(r)
                ? r.outcome === "correct"
                  ? "clean"
                  : "assisted"
                : "saved";
            return (
              <li key={item.id} data-state={state} aria-current={state === "active" ? "step" : undefined}>
                <span className="sr-only">
                  {i + 1} · {state === "active" ? c.waiting : state === "waiting" ? c.pending : c[state]}
                </span>
              </li>
            );
          })}
        </ol>
        {training && visible.length > 1 && (
          <ul className={styles.alternateTargets} aria-label={c.otherTargets}>
            {visible.slice(1).map((item) => (
              <li key={item.id}>{item.term}</li>
            ))}
          </ul>
        )}
        <div className={styles.arena}>
          <div
            ref={stage}
            className={styles.stage}
            data-still={still}
            data-game-motion={enabled ? "on" : "off"}
            aria-hidden="true"
            onPointerDown={(event) => {
              if (!paused && event.button === 0) {
                event.preventDefault();
                input.current?.focus({ preventScroll: true });
              }
            }}
          >
            <FlightScenery />
            {visible.map((item, i) => {
              const active = i === 0 && target !== null;
              const lane = [37, 72, 22, 61][sourceItems.indexOf(item) % 4] ?? 50;
              const filled = active ? target.filled : 0;
              const shown = active ? target.shown : item.givenLetters;
              return (
                <div
                  key={item.id}
                  className={styles.contact}
                  data-contact=""
                  data-item={item.id}
                  data-lane={lane}
                  data-training={training}
                  data-active={active}
                  data-stamped={active && done}
                  style={{ "--lane": lane + "%" } as CSSProperties}
                >
                  <div className={styles.hull} data-hull="" data-destroyed={Boolean(active && result && hit(result))}>
                    <Spacecraft enemy variant={index + i} />
                  </div>
                  <div className={styles.lock}>
                    <div className={styles.cue}>
                      {item.prompt}
                      {item.partOfSpeech && <small> · {item.partOfSpeech}</small>}
                    </div>
                    <div className={styles.cells}>
                      {Array.from(item.term).map((letter, pos) => (
                        <span
                          key={pos}
                          data-slot={pos}
                          data-blank={/[\s'’-]/.test(letter)}
                          data-filled={pos < filled}
                          data-next={active && pos === filled}
                          data-hint={pos >= filled && pos < shown}
                        >
                          {pos < filled || pos < shown || (active && target.copying) || /[\s'’-]/.test(letter)
                            ? letter
                            : "\u00a0"}
                        </span>
                      ))}
                    </div>
                    {active && miss && !done && target.filled === miss.at && (
                      <small key={target.misses.length} className={styles.miss}>
                        {c.wrong.replace("{letter}", miss.key)}
                      </small>
                    )}
                  </div>
                </div>
              );
            })}
            <canvas className={styles.effects} ref={effectsCanvas} />
            <div ref={plane} className={styles.ship}>
              <Spacecraft />
              <span className={styles.muzzle} ref={muzzle} />
            </div>
            {result && (
              <div className={styles.stamp} data-hit={hit(result)}>
                <strong>
                  {hit(result) ? (result.outcome === "correct" ? "+100" : "+50") : "↗"}{" "}
                  {hit(result) ? c.points : c.saved}
                </strong>
                <span>
                  {term} · {target?.item.meaning}
                </span>
              </div>
            )}
          </div>
          {paused && (
            <section className={styles.pausePanel} aria-labelledby="flight-paused">
              <h2 id="flight-paused">{c.paused}</h2>
              <div className={styles.pauseActions}>
                <Button ref={resumeButton} variant="primary" onClick={() => setPaused(false)}>
                  {c.resume}
                </Button>
                <Button variant="text" onClick={exitWave}>
                  {c.exit}
                </Button>
              </div>
            </section>
          )}
        </div>
        <div className={styles.controls} hidden={paused}>
          <label className={styles.answerLabel} htmlFor="flight-answer">
            {target?.copying ? c.copy : c.answer}
          </label>
          <div className={styles.actions}>
            {index === 0 && target?.filled === 0 && !target.misses.length && !done && (
              <span className={styles.typingCue}>{c.typeToFire}</span>
            )}
            <input
              id="flight-answer"
              ref={input}
              className={styles.answer}
              type="text"
              aria-label={c.answer}
              aria-describedby="flight-prompt"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              onPaste={(e) => e.preventDefault()}
              onDrop={(e) => e.preventDefault()}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || composing.current || !live.current) return;
                if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                  e.preventDefault();
                  update(e.key === "ArrowUp" ? hintTarget(live.current) : giveUpTarget(live.current));
                } else if (e.key === "Enter") e.preventDefault();
              }}
            />
            <div className={styles.assists}>
              <Button
                variant="text"
                aria-keyshortcuts="ArrowUp"
                disabled={done || target?.copying}
                onClick={() => {
                  if (live.current) update(hintTarget(live.current));
                  input.current?.focus();
                }}
              >
                <kbd>↑</kbd> {c.hint}
              </Button>
              <Button
                variant="text"
                aria-keyshortcuts="ArrowDown"
                disabled={done || target?.copying}
                onClick={() => {
                  if (live.current) update(giveUpTarget(live.current));
                  input.current?.focus();
                }}
              >
                <kbd aria-hidden="true">↓</kbd> {c.reveal}
              </Button>
            </div>
          </div>
        </div>
      </div>
      <div id="flight-prompt" className="sr-only" role="status" aria-atomic="true">
        {target && (
          <>
            {c.target} {target.item.prompt}, {target.item.partOfSpeech}, {Array.from(term).length} {c.slots}.{" "}
            {target.shown > 0 && (
              <>
                {c.start} {term.slice(0, target.shown)}.{" "}
              </>
            )}
            {target.copying && (
              <>
                {c.copy} {term}.
              </>
            )}
            {miss && !done && (
              <>
                {c.wrong.replace("{letter}", miss.key)}, {Math.max(0, 3 - target.misses.length)} {c.left}.
              </>
            )}
            {result && (
              <>
                {hit(result) ? c.clean : c.saved} · {term}, {target.item.meaning}
              </>
            )}
          </>
        )}
      </div>
      {target?.imeWarning && (
        <p className={styles.notice} role="status">
          {c.inputMethod}
        </p>
      )}
    </section>
  );
}
