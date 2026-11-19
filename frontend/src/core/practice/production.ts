import { rankByMistakes, type MistakeSummary } from "../learning/signals";
import { canonicalGrammarTopicId } from "../grammar/map";
import type { LocalizedText } from "../grammar/types";
import { normalizePracticeAnswer } from "./practice";

export interface GrammarTransform {
  readonly id: string;
  readonly topicId: string;
  readonly instruction: LocalizedText;
  readonly source: string;
  readonly answers: readonly string[];
  readonly model: string;
  readonly explanation: LocalizedText;
}

export interface SentenceUseEvidence {
  readonly containsTarget: boolean;
  readonly wordCount: number;
  readonly enoughContext: boolean;
}

const text = (en: string, vi: string): LocalizedText => Object.freeze({ en, vi });
const transform = (
  id: string,
  topicId: string,
  instruction: LocalizedText,
  source: string,
  answers: string[],
  model: string,
  explanation: LocalizedText,
): GrammarTransform =>
  Object.freeze({ id, topicId, instruction, source, answers: Object.freeze(answers), model, explanation });

export const GRAMMAR_TRANSFORMS: readonly GrammarTransform[] = Object.freeze([
  transform(
    "passive-past",
    "passive-tenses",
    text("Rewrite in the passive. Do not add an agent.", "Viết lại ở dạng bị động. Không thêm tác nhân."),
    "Someone stole my bike.",
    ["My bike was stolen."],
    "My bike was stolen.",
    text(
      "Past simple passive uses was/were + V3. The object my bike becomes the new subject.",
      "Bị động quá khứ đơn dùng was/were + V3. Tân ngữ my bike trở thành chủ ngữ mới.",
    ),
  ),
  transform(
    "passive-present",
    "passive-basics",
    text("Rewrite in the passive.", "Viết lại ở dạng bị động."),
    "People speak English in many countries.",
    ["English is spoken in many countries."],
    "English is spoken in many countries.",
    text("Present simple passive uses am/is/are + V3.", "Bị động hiện tại đơn dùng am/is/are + V3."),
  ),
  transform(
    "reported-will",
    "reported-statements",
    text(
      "Report the sentence. Use the normal backshift and time change.",
      "Tường thuật lại câu. Dùng lùi thì và đổi mốc thời gian thông thường.",
    ),
    "“I will call you tomorrow,” she said.",
    ["She said she would call me the next day.", "She said that she would call me the next day."],
    "She said she would call me the next day.",
    text(
      "Will normally backshifts to would, and tomorrow becomes the next day when the reporting context is in the past.",
      "Will thường lùi thành would, và tomorrow đổi thành the next day khi ngữ cảnh tường thuật ở quá khứ.",
    ),
  ),
  transform(
    "reported-present",
    "reported-statements",
    text("Report the sentence with a past reporting verb.", "Tường thuật lại câu với động từ tường thuật ở quá khứ."),
    "“I am tired,” he said.",
    ["He said he was tired.", "He said that he was tired."],
    "He said he was tired.",
    text(
      "Present be commonly backshifts to past be after a past reporting verb.",
      "Be hiện tại thường lùi về be quá khứ sau động từ tường thuật ở quá khứ.",
    ),
  ),
  transform(
    "wish-present",
    "wish-if-only",
    text("Rewrite with wish.", "Viết lại với wish."),
    "I don't know the answer.",
    ["I wish I knew the answer."],
    "I wish I knew the answer.",
    text(
      "A wish about an unreal present situation uses a past form.",
      "Wish về tình huống hiện tại trái thực tế dùng dạng quá khứ.",
    ),
  ),
  transform(
    "wish-past",
    "wish-if-only",
    text("Rewrite with wish to express past regret.", "Viết lại với wish để diễn tả tiếc nuối về quá khứ."),
    "I didn't study harder.",
    ["I wish I had studied harder."],
    "I wish I had studied harder.",
    text("Past regret uses wish + past perfect.", "Tiếc nuối quá khứ dùng wish + past perfect."),
  ),
  transform(
    "second-conditional",
    "second-conditional",
    text("Rewrite as a second conditional.", "Viết lại thành câu điều kiện loại 2."),
    "I don't have enough time, so I can't help.",
    ["If I had enough time, I could help."],
    "If I had enough time, I could help.",
    text(
      "The hypothetical condition uses a past form; the result uses would/could + V1.",
      "Điều kiện giả định dùng dạng quá khứ; kết quả dùng would/could + V1.",
    ),
  ),
  transform(
    "third-conditional",
    "third-conditional",
    text("Rewrite as a third conditional.", "Viết lại thành câu điều kiện loại 3."),
    "We left late, so we missed the train.",
    ["If we had left earlier, we would have caught the train."],
    "If we had left earlier, we would have caught the train.",
    text(
      "An unreal past condition uses if + past perfect and would have + V3.",
      "Điều kiện quá khứ không có thật dùng if + past perfect và would have + V3.",
    ),
  ),
  transform(
    "relative-who",
    "defining-relatives",
    text("Combine the sentences with a defining relative clause.", "Nối hai câu bằng mệnh đề quan hệ xác định."),
    "The woman called you. She is my manager.",
    ["The woman who called you is my manager."],
    "The woman who called you is my manager.",
    text(
      "Who replaces she and becomes the subject of the relative clause.",
      "Who thay cho she và làm chủ ngữ của mệnh đề quan hệ.",
    ),
  ),
  transform(
    "despite-noun",
    "concession-contrast",
    text("Rewrite using despite + noun phrase.", "Viết lại dùng despite + cụm danh từ."),
    "Although it was raining, we went out.",
    ["Despite the rain, we went out."],
    "Despite the rain, we went out.",
    text(
      "Despite takes a noun phrase here; although introduces a full clause.",
      "Despite đi với cụm danh từ trong câu này; although mở đầu một mệnh đề đầy đủ.",
    ),
  ),
  transform(
    "too-enough",
    "too-enough",
    text("Rewrite using enough.", "Viết lại dùng enough."),
    "The box is too heavy for me to lift.",
    ["I am not strong enough to lift the box.", "I'm not strong enough to lift the box."],
    "I'm not strong enough to lift the box.",
    text(
      "Too + adjective describes excess; not + opposite adjective + enough expresses the same limitation from another angle.",
      "Too + tính từ diễn tả quá mức; not + tính từ trái nghĩa + enough diễn tả cùng giới hạn theo góc nhìn khác.",
    ),
  ),
  transform(
    "negative-inversion",
    "negative-inversion",
    text("Rewrite with Never at the beginning.", "Viết lại với Never ở đầu câu."),
    "I have never seen such a clear example.",
    ["Never have I seen such a clear example."],
    "Never have I seen such a clear example.",
    text(
      "A fronted negative expression triggers auxiliary–subject inversion.",
      "Cụm phủ định đưa lên đầu câu kích hoạt đảo trợ động từ–chủ ngữ.",
    ),
  ),
]);

export function normalizeProductionAnswer(value: unknown): string {
  return normalizePracticeAnswer(
    String(value || "")
      .replace(/[“”]/g, '"')
      .replace(/[’]/g, "'")
      .replace(/[.!?]+$/g, ""),
  );
}

export function checkTransformationAnswer(answer: unknown, accepted: readonly string[] = []): boolean {
  const actual = normalizeProductionAnswer(answer);
  return Boolean(actual && accepted.some((item) => actual === normalizeProductionAnswer(item)));
}

export function sentenceUseEvidence(sentence: unknown, target: unknown): SentenceUseEvidence {
  const source = String(sentence || "").trim();
  const term = String(target || "").trim();
  const words = source.match(/[\p{L}\p{N}'’-]+/gu) || [];
  const normalizedWords = words.map((word) => word.normalize("NFKC").toLocaleLowerCase().replace(/[’]/g, "'"));
  const targetWords = (term.match(/[\p{L}\p{N}'’-]+/gu) || []).map((word) =>
    word.normalize("NFKC").toLocaleLowerCase().replace(/[’]/g, "'"),
  );
  const [onlyTarget] = targetWords;
  const containsTarget =
    targetWords.length === 1 && onlyTarget !== undefined
      ? normalizedWords.includes(onlyTarget)
      : targetWords.length > 1 &&
        normalizedWords.some((_, start) =>
          targetWords.every((word, offset) => normalizedWords[start + offset] === word),
        );
  return { containsTarget, wordCount: words.length, enoughContext: words.length >= 5 };
}

export function localizeProductionValue(
  value: string | Partial<LocalizedText> | null | undefined,
  locale = "en",
): string {
  if (typeof value === "string") return value;
  return locale === "vi" ? value?.vi || value?.en || "" : value?.en || value?.vi || "";
}

export function grammarTransformsForTopic(
  topicId: unknown,
  summaries: readonly MistakeSummary[] = [],
): GrammarTransform[] {
  const canonical = canonicalGrammarTopicId(topicId);
  if (!canonical) return [];
  const deck = GRAMMAR_TRANSFORMS.filter((item) => item.topicId === canonical);
  return rankByMistakes(deck, summaries, (item) => `transform:${item.id}`);
}

export function rankedGrammarTransforms(summaries: readonly MistakeSummary[] = []): GrammarTransform[] {
  return rankByMistakes(GRAMMAR_TRANSFORMS, summaries, (item) => `transform:${item.id}`);
}

export function productionTargetLabel(key: unknown): string {
  const value = String(key || "");
  if (value.startsWith("word:")) return `Use · ${value.slice(5)}`;
  if (value.startsWith("recall:")) return `Recall · ${value.slice(7)}`;
  if (value.startsWith("transform:")) {
    const item = GRAMMAR_TRANSFORMS.find((entry) => `transform:${entry.id}` === value);
    return item ? `Rewrite · ${item.model}` : value;
  }
  return value;
}
