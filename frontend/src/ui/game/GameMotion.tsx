import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { useI18n } from "../i18n";
import styles from "./Game.module.css";

const storageKey = "vade.orbit.motion";
const mediaQuery = "(prefers-reduced-motion: reduce)";
type Preference = "system" | "on" | "off";

function preference(value: string | null): Preference {
  return value === "on" || value === "off" ? value : "system";
}

function readPreference(): Preference {
  try {
    return preference(window.localStorage.getItem(storageKey));
  } catch {
    return "system";
  }
}

function subscribeMotion(change: () => void) {
  const media = window.matchMedia(mediaQuery);
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
}

export function useGameMotion() {
  const [mode, setMode] = useState<Preference>(readPreference);
  const reduced = useSyncExternalStore(subscribeMotion, () => window.matchMedia(mediaQuery).matches);
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === storageKey || event.key === null) setMode(readPreference());
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  function select(value: string) {
    const next = preference(value);
    setMode(next);
    try {
      if (next === "system") window.localStorage.removeItem(storageKey);
      else window.localStorage.setItem(storageKey, next);
    } catch {
      /* Still apply the choice in this view when storage is unavailable. */
    }
  }
  return { mode, reduced, enabled: mode === "system" ? !reduced : mode === "on", select };
}

export function MotionPicker({
  motion,
  onSelect,
}: {
  motion: ReturnType<typeof useGameMotion>;
  onSelect?: () => void;
}) {
  const { t } = useI18n();
  const statusId = useId();
  return (
    <div className={styles.motionSetting}>
      <label className={styles.motionPicker}>
        {t("game.effects")}
        <select
          aria-describedby={motion.mode === "system" ? statusId : undefined}
          value={motion.mode}
          onChange={(event) => {
            motion.select(event.target.value);
            onSelect?.();
          }}
        >
          <option value="system">{t("game.effectsSystem")}</option>
          <option value="on">{t("game.effectsOn")}</option>
          <option value="off">{t("game.effectsOff")}</option>
        </select>
      </label>
      {motion.mode === "system" && (
        <small id={statusId}>{t(motion.reduced ? "game.effectsSystemOff" : "game.effectsSystemOn")}</small>
      )}
    </div>
  );
}
