// Port of mistakeTargetLabel from extension/chrome/lib/mistake-view.js.
// Listening and speaking labels need drill data that moves over with the IPA
// slice (P3 #6); until then they fall back to the raw target key.
import type { MistakeSummary } from "../learning/signals";
import { grammarTopic } from "../grammar/map";
import { ipaSound } from "../ipa/map";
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
      return key.startsWith("dictation:") ? `Dictation · ${key.slice("dictation:".length).replaceAll("-", " ")}` : key;
    case "VOCABULARY":
    case "WRITING":
      return productionTargetLabel(key);
    default:
      return key;
  }
}
