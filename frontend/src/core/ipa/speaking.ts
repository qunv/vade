// Prompt data and pure helpers from extension/chrome/lib/speaking-practice.js
// (the DOM rendering moved to ui/ipa). Speaking practice is a timed self-check:
// no microphone or recording is involved. Content is copied verbatim.
import type { LocalizedText } from "../grammar/types";
import { mistakePriority, type MistakeSummary } from "../learning/signals";

export interface SpeakingPrompt {
  readonly id: string;
  readonly grammarTarget: string;
  readonly grammarCue: string;
  readonly question: LocalizedText;
  readonly cues: readonly LocalizedText[];
  readonly model: string;
}

const text = (en: string, vi: string): LocalizedText => Object.freeze({ en, vi });
const prompt = (
  id: string,
  grammarTarget: string,
  grammarCue: string,
  question: LocalizedText,
  cues: LocalizedText[],
  model: string,
): SpeakingPrompt => Object.freeze({ id, grammarTarget, grammarCue, question, cues: Object.freeze(cues), model });

export const SPEAKING_PROMPTS: readonly SpeakingPrompt[] = Object.freeze([
  prompt(
    "recent-learning",
    "present-perfect",
    "have/has + V3",
    text("Talk about something useful you have learned recently.", "Hãy nói về một điều hữu ích bạn đã học gần đây."),
    [text("What did you learn?", "Bạn đã học điều gì?"), text("How has it helped you?", "Nó đã giúp bạn như thế nào?")],
    "I've recently learned how to plan my work in smaller steps, and it has helped me stay focused.",
  ),
  prompt(
    "imagined-place",
    "second-conditional",
    "If + past, would + V1",
    text(
      "If you could live anywhere for one year, where would you live and why?",
      "Nếu có thể sống ở bất kỳ đâu trong một năm, bạn sẽ sống ở đâu và vì sao?",
    ),
    [
      text("Describe the place.", "Mô tả nơi đó."),
      text("Explain what you would do there.", "Giải thích bạn sẽ làm gì ở đó."),
    ],
    "If I could live anywhere for a year, I'd choose a small city near the sea because I'd like a slower daily rhythm.",
  ),
  prompt(
    "past-change",
    "past-simple",
    "past simple + sequencing",
    text(
      "Tell a short story about a time your plans changed unexpectedly.",
      "Kể một câu chuyện ngắn về lần kế hoạch của bạn thay đổi bất ngờ.",
    ),
    [
      text("What was the original plan?", "Kế hoạch ban đầu là gì?"),
      text("What happened next?", "Sau đó chuyện gì xảy ra?"),
    ],
    "Last month I planned to travel on Saturday, but my train was cancelled, so I stayed home and changed the trip to Sunday.",
  ),
  prompt(
    "give-advice",
    "should-ought-to",
    "should / could + V1",
    text(
      "Give three pieces of advice to someone who wants to improve their English.",
      "Đưa ra ba lời khuyên cho một người muốn cải thiện tiếng Anh.",
    ),
    [
      text("Include one daily habit.", "Nêu một thói quen hằng ngày."),
      text("Explain why one tip matters.", "Giải thích vì sao một lời khuyên quan trọng."),
    ],
    "You should read a little every day, and you could keep a short mistake list so the same problem becomes easier to notice.",
  ),
  prompt(
    "future-plan",
    "be-going-to",
    "be going to + V1",
    text(
      "Describe one plan you are going to complete this week.",
      "Mô tả một kế hoạch bạn sẽ hoàn thành trong tuần này.",
    ),
    [
      text("Say what you are going to do.", "Nói bạn sẽ làm gì."),
      text("Mention one possible obstacle.", "Nêu một trở ngại có thể xảy ra."),
    ],
    "I'm going to finish a small project this week, and I'm going to block two evenings so I have enough time for it.",
  ),
  prompt(
    "wish-skill",
    "wish-if-only",
    "wish + past simple",
    text("Talk about one skill you wish you were better at.", "Nói về một kỹ năng bạn ước mình giỏi hơn."),
    [
      text("Why does the skill matter to you?", "Vì sao kỹ năng đó quan trọng với bạn?"),
      text("What are you doing about it now?", "Hiện giờ bạn đang làm gì để cải thiện?"),
    ],
    "I wish I were better at speaking in meetings because I often know the idea but need more time to express it clearly.",
  ),
  prompt(
    "compare-learning",
    "comparatives",
    "comparative forms + whereas/but",
    text(
      "Compare two ways of learning English and say which works better for you.",
      "So sánh hai cách học tiếng Anh và nói cách nào hiệu quả hơn với bạn.",
    ),
    [
      text("Give one advantage of each.", "Nêu một ưu điểm của mỗi cách."),
      text("Choose one for your own routine.", "Chọn một cách cho thói quen của bạn."),
    ],
    "Reading articles is more realistic than studying isolated sentences, but short drills are easier to repeat when I need focused practice.",
  ),
  prompt(
    "first-conditional-plan",
    "first-conditional",
    "If + present, will + V1",
    text(
      "Explain what you will do if you have an extra free hour tomorrow.",
      "Giải thích bạn sẽ làm gì nếu ngày mai có thêm một giờ rảnh.",
    ),
    [
      text("Use one real condition.", "Dùng một điều kiện có khả năng xảy ra."),
      text("Add a reason for your choice.", "Thêm lý do cho lựa chọn của bạn."),
    ],
    "If I have an extra hour tomorrow, I'll go for a walk because I usually think more clearly after some time outside.",
  ),
]);

/** Up to `limit` distinct recently saved words, to weave into the answer. */
export function recentSpeakingWords(
  home: { readonly recent?: readonly { readonly display_text?: string | null; readonly text?: string | null }[] } = {},
  limit = 2,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of home.recent ?? []) {
    const value = String(item.display_text || item.text || "").trim();
    const key = value.toLocaleLowerCase();
    if (!value || seen.has(key)) continue;
    seen.add(key);
    out.push(value);
    if (out.length >= limit) break;
  }
  return out;
}

/** Prompts first that address recent speaking misses, then related grammar misses. */
export function rankSpeakingPrompts(
  speaking: readonly MistakeSummary[] = [],
  grammar: readonly MistakeSummary[] = [],
): SpeakingPrompt[] {
  const direct = new Map(speaking.map((item) => [String(item.target_key ?? ""), mistakePriority(item)]));
  const grammarScores = new Map<string, number>();
  for (const item of grammar) {
    const key = String(item.target_key ?? "");
    grammarScores.set(key, Math.max(grammarScores.get(key) ?? 0, mistakePriority(item)));
  }
  const score = (item: SpeakingPrompt) =>
    (direct.get(`speak:${item.id}`) ?? 0) * 1000 + (grammarScores.get(item.grammarTarget) ?? 0);
  return [...SPEAKING_PROMPTS].sort((left, right) => score(right) - score(left));
}

export function speakingTargetLabel(key: unknown): string {
  const item = SPEAKING_PROMPTS.find((entry) => `speak:${entry.id}` === String(key ?? ""));
  return item ? `Speaking · ${item.question.en}` : String(key ?? "");
}
