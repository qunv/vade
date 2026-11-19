import { canonicalGrammarTopicId } from "./map";
import { rankByMistakes, type MistakeSummary } from "../learning/signals";
import type { LocalizedText } from "./types";

export interface GrammarExercise {
  readonly id: string;
  readonly topicId: string;
  readonly prompt: LocalizedText;
  readonly choices: readonly string[];
  readonly answer: string;
  readonly explanation: LocalizedText;
  readonly contrastKey: string;
}

const text = (en: string, vi: string): LocalizedText => Object.freeze({ en, vi });
const exercise = (
  id: string,
  topicId: string,
  prompt: LocalizedText,
  choices: string[],
  answer: string,
  explanation: LocalizedText,
  contrastKey = "",
): GrammarExercise =>
  Object.freeze({
    id,
    topicId,
    prompt,
    choices: Object.freeze(choices),
    answer,
    explanation,
    contrastKey,
  });

export const GRAMMAR_PRACTICE: readonly GrammarExercise[] = Object.freeze([
  exercise(
    "pp-vs-past-1",
    "present-perfect",
    text("I ___ him yesterday.", "Tôi ___ anh ấy hôm qua."),
    ["have seen", "saw", "see", "had seen"],
    "saw",
    text(
      "Yesterday is a finished past time, so use the past simple.",
      "Yesterday là mốc quá khứ đã kết thúc nên dùng quá khứ đơn.",
    ),
    "past-simple",
  ),
  exercise(
    "pp-vs-past-2",
    "present-perfect",
    text("We ___ each other since university.", "Chúng tôi ___ nhau từ thời đại học."),
    ["know", "knew", "have known", "are knowing"],
    "have known",
    text(
      "Since marks a starting point for a state that continues to now.",
      "Since đánh dấu điểm bắt đầu của trạng thái vẫn kéo dài đến hiện tại.",
    ),
    "past-simple",
  ),
  exercise(
    "simple-vs-continuous",
    "present-simple",
    text(
      "She usually ___ from home, but this week she ___ at the office.",
      "Cô ấy thường ___ ở nhà, nhưng tuần này cô ấy ___ tại văn phòng.",
    ),
    ["works / is working", "is working / works", "works / works", "is working / is working"],
    "works / is working",
    text(
      "Use present simple for the normal routine and present continuous for the temporary situation.",
      "Dùng hiện tại đơn cho thói quen và hiện tại tiếp diễn cho tình huống tạm thời.",
    ),
    "present-continuous",
  ),
  exercise(
    "past-background",
    "past-continuous",
    text("While I ___ dinner, the lights went out.", "Trong khi tôi ___ bữa tối thì điện tắt."),
    ["made", "was making", "have made", "had made"],
    "was making",
    text(
      "The cooking was already in progress when the shorter event happened.",
      "Việc nấu ăn đang diễn ra khi sự kiện ngắn hơn xảy ra.",
    ),
    "past-simple",
  ),
  exercise(
    "earlier-past",
    "past-perfect",
    text("By the time we arrived, the film ___.", "Khi chúng tôi đến thì bộ phim ___."),
    ["started", "has started", "had started", "was starting"],
    "had started",
    text("The film started before the later past reference point.", "Bộ phim bắt đầu trước mốc quá khứ đến sau."),
    "past-simple",
  ),
  exercise(
    "will-going-to",
    "be-going-to",
    text("Look at those clouds. It ___ rain.", "Nhìn những đám mây kia. Trời ___ mưa."),
    ["will", "is going to", "is", "has"],
    "is going to",
    text(
      "Present evidence makes going to the natural prediction.",
      "Dấu hiệu hiện tại khiến going to là lựa chọn tự nhiên cho dự đoán.",
    ),
    "future-will",
  ),
  exercise(
    "first-conditional",
    "first-conditional",
    text("If it ___ tomorrow, we'll stay home.", "Nếu ngày mai trời ___, chúng tôi sẽ ở nhà."),
    ["will rain", "rains", "rained", "would rain"],
    "rains",
    text(
      "The if-clause of a real future conditional normally uses the present simple.",
      "Mệnh đề if của điều kiện tương lai có thật thường dùng hiện tại đơn.",
    ),
    "second-conditional",
  ),
  exercise(
    "second-conditional",
    "second-conditional",
    text(
      "If I ___ more time, I would learn another language.",
      "Nếu tôi ___ nhiều thời gian hơn, tôi sẽ học thêm một ngôn ngữ.",
    ),
    ["have", "had", "will have", "had had"],
    "had",
    text(
      "Second conditional uses a past form for an unreal or hypothetical present/future situation.",
      "Điều kiện loại 2 dùng dạng quá khứ cho tình huống hiện tại/tương lai giả định.",
    ),
    "first-conditional",
  ),
  exercise(
    "third-conditional",
    "third-conditional",
    text("If we ___ earlier, we would have caught the train.", "Nếu chúng tôi ___ sớm hơn, chúng tôi đã bắt kịp tàu."),
    ["left", "had left", "would leave", "have left"],
    "had left",
    text(
      "Third conditional looks back at an unreal past: if + past perfect.",
      "Điều kiện loại 3 nhìn lại quá khứ không có thật: if + past perfect.",
    ),
    "second-conditional",
  ),
  exercise(
    "wish-present",
    "wish-if-only",
    text("I don't know the answer. I wish I ___ it.", "Tôi không biết đáp án. Tôi ước mình ___ nó."),
    ["know", "knew", "had known", "would know"],
    "knew",
    text(
      "Wish about a present unreal situation uses a past form.",
      "Wish về tình huống hiện tại trái thực tế dùng dạng quá khứ.",
    ),
    "wish-past",
  ),
  exercise(
    "must-have-to",
    "must-have-to",
    text(
      "You ___ show your passport at border control; it's a legal requirement.",
      "Bạn ___ xuất trình hộ chiếu tại kiểm soát biên giới; đây là yêu cầu pháp lý.",
    ),
    ["should", "have to", "might", "could"],
    "have to",
    text(
      "Have to is natural for an external rule or requirement.",
      "Have to tự nhiên khi nói về quy định hoặc yêu cầu từ bên ngoài.",
    ),
    "should-ought-to",
  ),
  exercise(
    "dont-have-to",
    "must-have-to",
    text("You ___ come early; the meeting starts at ten.", "Bạn ___ đến sớm; cuộc họp bắt đầu lúc mười giờ."),
    ["mustn't", "don't have to", "shouldn't", "can't"],
    "don't have to",
    text(
      "Don't have to means there is no obligation. Mustn't means prohibition.",
      "Don't have to nghĩa là không bắt buộc; mustn't nghĩa là bị cấm.",
    ),
    "mustnt",
  ),
  exercise(
    "articles-generic",
    "zero-article",
    text("___ water is essential for life.", "___ nước là thiết yếu cho sự sống."),
    ["A", "An", "The", "Ø (no article)"],
    "Ø (no article)",
    text(
      "Uncountable nouns used generically normally take no article.",
      "Danh từ không đếm được dùng theo nghĩa chung thường không có mạo từ.",
    ),
    "definite-article",
  ),
  exercise(
    "few-little",
    "few-little",
    text("We still have ___ time, so let's get coffee.", "Chúng ta vẫn còn ___ thời gian, nên đi uống cà phê nhé."),
    ["few", "a few", "little", "a little"],
    "a little",
    text(
      "Time is uncountable, and a little presents the small amount positively as still available.",
      "Time không đếm được và a little diễn tả tích cực rằng vẫn còn một ít.",
    ),
    "few",
  ),
  exercise(
    "gerund-preposition",
    "gerunds",
    text("She's interested in ___ abroad.", "Cô ấy quan tâm đến việc ___ ở nước ngoài."),
    ["work", "to work", "working", "worked"],
    "working",
    text(
      "After a preposition, use the -ing form when the complement is a verb.",
      "Sau giới từ, dùng dạng -ing khi phần bổ ngữ là động từ.",
    ),
    "to-infinitive",
  ),
  exercise(
    "remember-pattern",
    "verb-patterns",
    text("Remember ___ the door before you leave.", "Hãy nhớ ___ cửa trước khi bạn đi."),
    ["locking", "to lock", "lock", "locked"],
    "to lock",
    text(
      "Remember to do refers to an action you still need to perform; remember doing recalls a past action.",
      "Remember to do là nhớ thực hiện việc còn phải làm; remember doing là nhớ lại việc đã làm.",
    ),
    "gerunds",
  ),
  exercise(
    "passive",
    "passive-basics",
    text("The reports ___ every Friday.", "Các báo cáo ___ mỗi thứ Sáu."),
    ["send", "are sent", "sent", "are sending"],
    "are sent",
    text("Present simple passive uses am/is/are + V3.", "Bị động hiện tại đơn dùng am/is/are + V3."),
    "active-passive-choice",
  ),
  exercise(
    "reported-speech",
    "reported-statements",
    text("'I am tired.' → She said she ___.", "'I am tired.' → Cô ấy nói rằng cô ấy ___."),
    ["is tired", "was tired", "has tired", "will be tired"],
    "was tired",
    text(
      "With a past reporting verb, present be commonly backshifts to past be.",
      "Với động từ tường thuật ở quá khứ, be hiện tại thường lùi về be quá khứ.",
    ),
    "direct-speech",
  ),
  exercise(
    "relative-clause",
    "defining-relatives",
    text("The woman ___ called you is my manager.", "Người phụ nữ ___ gọi cho bạn là quản lý của tôi."),
    ["which", "who", "where", "whose"],
    "who",
    text(
      "Use who for a person functioning as the subject of the relative clause.",
      "Dùng who cho người làm chủ ngữ của mệnh đề quan hệ.",
    ),
    "relative-pronouns",
  ),
  exercise(
    "negative-inversion",
    "negative-inversion",
    text("Rarely ___ such a clear example.", "Hiếm khi ___ một ví dụ rõ như vậy."),
    ["we see", "do we see", "we do see", "see we"],
    "do we see",
    text(
      "A fronted negative/restrictive adverb triggers auxiliary–subject inversion.",
      "Trạng từ phủ định/hạn chế đưa lên đầu kích hoạt đảo trợ động từ–chủ ngữ.",
    ),
    "neutral-order",
  ),
]);

export function localizeGrammarPractice(
  value: string | Partial<LocalizedText> | null | undefined,
  locale = "en",
): string {
  if (typeof value === "string") return value;
  return locale === "vi" ? value?.vi || value?.en || "" : value?.en || value?.vi || "";
}

export function grammarPracticeForTopic(
  topicId: unknown,
  summaries: readonly MistakeSummary[] = [],
): GrammarExercise[] {
  const canonical = canonicalGrammarTopicId(topicId);
  if (!canonical) return [];
  const deck = GRAMMAR_PRACTICE.filter((item) => item.topicId === canonical);
  return rankByMistakes(deck, normalizeGrammarSummaries(summaries), (item) => item.topicId);
}

export function rankedGrammarPractice(summaries: readonly MistakeSummary[] = []): GrammarExercise[] {
  return rankByMistakes(GRAMMAR_PRACTICE, normalizeGrammarSummaries(summaries), (item) => item.topicId);
}

function normalizeGrammarSummaries(summaries: readonly MistakeSummary[] | null | undefined): MistakeSummary[] {
  return (Array.isArray(summaries) ? summaries : []).map((item) => {
    const canonical = canonicalGrammarTopicId(item?.target_key);
    return canonical ? { ...item, target_key: canonical } : item;
  });
}
