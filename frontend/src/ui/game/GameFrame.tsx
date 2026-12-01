import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "../components/Button";
import { Icon } from "../components/Icon";
import { useI18n } from "../i18n";
import styles from "./Game.module.css";

export function FlightPage({ children }: { children: ReactNode }) {
  return (
    <GameFrame playing>
      <div className={styles.flightPage}>{children}</div>
    </GameFrame>
  );
}

export function GameFrame({ children, playing = false }: { children: ReactNode; playing?: boolean }) {
  const { t } = useI18n();
  const frame = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!playing) return;
    const sync = () => setFullscreen(document.fullscreenElement === frame.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, [playing]);

  async function toggleFullscreen() {
    const target = frame.current;
    if (!target) return;
    if (expanded) {
      setExpanded(false);
      return;
    }
    if (document.fullscreenElement === target) {
      await document.exitFullscreen().catch(() => undefined);
      return;
    }
    if (document.fullscreenEnabled && target.requestFullscreen) {
      try {
        await target.requestFullscreen();
        return;
      } catch {
        // Embedded browsers can deny native fullscreen.
      }
    }
    setExpanded(true);
  }

  const large = fullscreen || expanded;
  return (
    <div
      ref={frame}
      className={styles.frame}
      data-orbit-expanded={expanded ? "" : undefined}
      onKeyDownCapture={(event) => {
        if (expanded && event.key === "Escape" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          setExpanded(false);
        }
      }}
    >
      <header className={styles.header}>
        <h1>{t("game.title")}</h1>
        {playing && (
          <Button
            onMouseDown={(event) => {
              if (document.activeElement instanceof HTMLInputElement && frame.current?.contains(document.activeElement))
                event.preventDefault();
            }}
            onClick={() => void toggleFullscreen()}
          >
            <Icon name={large ? "minimize" : "maximize"} />
            {t(large ? "game.exitFullscreen" : "game.fullscreen")}
          </Button>
        )}
      </header>
      {children}
    </div>
  );
}
