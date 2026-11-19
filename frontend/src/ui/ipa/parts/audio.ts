import { useState } from "react";
import { speakTextAtRate } from "../../../core/ipa/pronunciation";
import { useI18n } from "../../i18n";

export interface AudioControls {
  /** Plays English text; the sr-only status says what played, or that audio is unavailable. */
  play(text: string, options?: { rate?: number; playing?: string }): void;
  readonly locale: string;
}

/** Speech playback with the learner's preferred English voice and a status line for screen readers. */
export function useAudio(locale: string) {
  const { t } = useI18n();
  const [status, setStatus] = useState("");
  const controls: AudioControls = {
    locale,
    play(text, { rate = 1, playing } = {}) {
      const played = speakTextAtRate(text, "en", locale, rate);
      setStatus(played ? (playing ?? t("ipa.playing", { word: text })) : t("ipa.audioUnavailable"));
    },
  };
  return { status, controls };
}
