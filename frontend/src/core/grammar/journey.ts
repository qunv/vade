import { mistakePriority, type MistakeSummary } from "../learning/signals";
import { normalizePracticeAnswer } from "../practice/practice";
import { canonicalGrammarTopicId } from "./map";

export interface GrammarStartEvidence extends MistakeSummary {
  readonly topicId: string;
}

export interface GrammarStartRecommendation {
  readonly mode: "recover" | "continue" | "start";
  readonly topicId: string;
  readonly evidence: GrammarStartEvidence | null;
}

export interface GrammarStartInput {
  readonly mistakes?: readonly MistakeSummary[] | null;
  readonly lastTopicId?: string;
}

export function grammarStartRecommendation({
  mistakes = [],
  lastTopicId = "",
}: GrammarStartInput = {}): GrammarStartRecommendation {
  const validMistakes: GrammarStartEvidence[] = (Array.isArray(mistakes) ? mistakes : [])
    .map((item) => ({ ...item, topicId: canonicalGrammarTopicId(item?.target_key) }))
    .filter((item) => item.topicId && Number(item?.recent_wrong || 0) > 0)
    .sort((left, right) => mistakePriority(right) - mistakePriority(left));
  const [top] = validMistakes;
  if (top) {
    return { mode: "recover", topicId: top.topicId, evidence: top };
  }
  const previous = canonicalGrammarTopicId(lastTopicId);
  if (previous) return { mode: "continue", topicId: previous, evidence: null };
  return { mode: "start", topicId: "basic-word-order", evidence: null };
}

export function checkGrammarQuickAnswer(answer: unknown, expected: unknown): boolean {
  const normalize = (value: unknown) => normalizePracticeAnswer(value).replace(/[.!?]+$/g, "");
  const actual = normalize(answer);
  const want = normalize(expected);
  return Boolean(actual && want && actual === want);
}
