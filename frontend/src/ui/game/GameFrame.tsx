import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "../components/Button";
import { Icon } from "../components/Icon";
import { useI18n } from "../i18n";
import styles from "./Game.module.css";

export function GameFrame({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const frame = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const sync = () => setFullscreen(document.fullscreenElement === frame.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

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
      </header>
      {children}
    </div>
  );
}
