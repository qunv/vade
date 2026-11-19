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
