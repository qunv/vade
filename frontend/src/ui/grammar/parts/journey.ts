import { canonicalGrammarTopicId } from "../../../core/grammar/map";

const JOURNEY_KEY = "vade.grammar.journey";

/** The last opened lesson. Per-device convenience, not secret: a failure just means no memory. */
export function loadGrammarJourney(): { lastTopicId: string } {
  try {
    const raw = window.localStorage.getItem(JOURNEY_KEY);
    const value: unknown = raw ? JSON.parse(raw) : null;
    const last = typeof value === "object" && value !== null && "lastTopicId" in value ? value.lastTopicId : "";
    return { lastTopicId: canonicalGrammarTopicId(last) };
  } catch {
    return { lastTopicId: "" };
  }
}

export function rememberGrammarTopic(topicId: string): void {
  const canonical = canonicalGrammarTopicId(topicId);
  if (!canonical) return;
  try {
    window.localStorage.setItem(
      JOURNEY_KEY,
      JSON.stringify({ lastTopicId: canonical, openedAt: new Date().toISOString() }),
    );
  } catch {
    // Storage may be unavailable or full.
  }
}
