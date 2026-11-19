// Port of mistakeTargetLabel from extension/chrome/lib/mistake-view.js.
import type { MistakeSummary } from "../learning/signals";
import { grammarTopic } from "../grammar/map";
import { listeningTargetLabel } from "../ipa/listening";
import { ipaSound } from "../ipa/map";
import { speakingTargetLabel } from "../ipa/speaking";
import { productionTargetLabel } from "../practice/production";

export function mistakeTargetLabel(item: MistakeSummary): string {
  const key = String(item.target_key ?? "");
  switch (item.domain) {
    case "GRAMMAR":
      return grammarTopic(key)?.title ?? key;
    case "PRONUNCIATION": {
      const sound = ipaSound(key);
      return sound ? `${sound.symbol} · ${sound.examples[0]?.word ?? ""}` : key;
    }
    case "LISTENING":
      return listeningTargetLabel(key);
    case "SPEAKING":
      return speakingTargetLabel(key);
    case "VOCABULARY":
    case "WRITING":
      return productionTargetLabel(key);
    default:
      return key;
  }
}

/** The confused alternative for a mistake, when the practice recorded one. */
export function mistakeContrastLabel(item: MistakeSummary & { readonly contrast_key?: string }): string {
  const key = String(item.contrast_key ?? "");
  if (!key) return "";
  if (item.domain === "GRAMMAR") return grammarTopic(key)?.title ?? key;
  if (item.domain === "PRONUNCIATION") return ipaSound(key)?.symbol ?? key;
  return key;
}

/** Where to practise a mistake again (web paths; the extension used hash routes). */
export function mistakePracticePath(item: MistakeSummary | string): string {
  const domain = typeof item === "string" ? item : item.domain;
  const target = typeof item === "string" ? "" : String(item.target_key ?? "");
  if (domain === "GRAMMAR") return "/grammar?tab=practice";
  if (domain === "WRITING" && target.startsWith("transform:")) return "/grammar?tab=produce";
  if (domain === "PRONUNCIATION") return "/ipa?tab=practice";
  if (domain === "LISTENING") return "/ipa?tab=listening";
  if (domain === "SPEAKING") return "/ipa?tab=speaking";
  return "/library";
}
