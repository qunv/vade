import { canonicalGrammarTopicId } from "./grammar-map.js";
import { mistakePriority } from "./learning-signals.js";
import { normalizePracticeAnswer } from "./practice.js";

export function grammarStartRecommendation({ mistakes = [], lastTopicId = "" } = {}) {
  const validMistakes = (Array.isArray(mistakes) ? mistakes : [])
    .map((item) => ({ ...item, topicId: canonicalGrammarTopicId(item?.target_key) }))
    .filter((item) => item.topicId && Number(item?.recent_wrong || 0) > 0)
    .sort((left, right) => mistakePriority(right) - mistakePriority(left));
  if (validMistakes[0]) {
    return { mode: "recover", topicId: validMistakes[0].topicId, evidence: validMistakes[0] };
  }
  const previous = canonicalGrammarTopicId(lastTopicId);
  if (previous) return { mode: "continue", topicId: previous, evidence: null };
  return { mode: "start", topicId: "basic-word-order", evidence: null };
}

export function checkGrammarQuickAnswer(answer, expected) {
  const normalize = (value) => normalizePracticeAnswer(value).replace(/[.!?]+$/g, "");
  const actual = normalize(answer);
  const want = normalize(expected);
  return Boolean(actual && want && actual === want);
}
