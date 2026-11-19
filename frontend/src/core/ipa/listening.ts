// Drill data and pure helpers from extension/chrome/lib/listening-lab.js (the
// DOM rendering moved to ui/ipa). Content is copied verbatim.
import type { LocalizedText } from "../grammar/types";

const text = (en: string, vi: string): LocalizedText => Object.freeze({ en, vi });

export interface MinimalPairDrill {
  readonly id: string;
  readonly left: { readonly word: string; readonly ipa: string };
  readonly right: { readonly word: string; readonly ipa: string };
  readonly answer: string;
  readonly focus: LocalizedText;
}

export interface DictationDrill {
  readonly id: string;
  readonly sentence: string;
  readonly skill: string;
  readonly hint: LocalizedText;
}

export interface ShadowingDrill {
  readonly id: string;
  readonly sentence: string;
  readonly chunks: readonly string[];
  readonly focus: LocalizedText;
}

export interface DictationComparison {
  readonly correct: boolean;
  readonly tokens: readonly { readonly expected: string; readonly match: boolean }[];
}

export const MINIMAL_PAIR_DRILLS: readonly MinimalPairDrill[] = Object.freeze([
  {
    id: "i-short-i-long",
    left: { word: "ship", ipa: "/ʃɪp/" },
    right: { word: "sheep", ipa: "/ʃiːp/" },
    answer: "ship",
    focus: text(
      "/ɪ/ vs /iː/ — relaxed short vowel vs longer tenser vowel",
      "/ɪ/ và /iː/ — âm ngắn thả lỏng so với âm dài căng hơn",
    ),
  },
  {
    id: "u-short-u-long",
    left: { word: "full", ipa: "/fʊl/" },
    right: { word: "fool", ipa: "/fuːl/" },
    answer: "fool",
    focus: text(
      "/ʊ/ vs /uː/ — short central-back vowel vs longer rounded vowel",
      "/ʊ/ và /uː/ — âm ngắn phía sau so với âm dài tròn môi",
    ),
  },
  {
    id: "theta-s",
    left: { word: "thin", ipa: "/θɪn/" },
    right: { word: "sin", ipa: "/sɪn/" },
    answer: "thin",
    focus: text(
      "/θ/ vs /s/ — tongue between teeth vs tongue behind the teeth",
      "/θ/ và /s/ — lưỡi giữa răng so với lưỡi ở sau răng",
    ),
  },
  {
    id: "eth-z",
    left: { word: "then", ipa: "/ðen/" },
    right: { word: "zen", ipa: "/zen/" },
    answer: "zen",
    focus: text(
      "/ð/ vs /z/ — voiced dental fricative vs voiced alveolar fricative",
      "/ð/ và /z/ — âm xát hữu thanh ở răng so với âm xát hữu thanh sau lợi",
    ),
  },
  {
    id: "f-v",
    left: { word: "fan", ipa: "/fæn/" },
    right: { word: "van", ipa: "/væn/" },
    answer: "van",
    focus: text(
      "/f/ vs /v/ — same lip/teeth position; only /v/ adds voice",
      "/f/ và /v/ — cùng vị trí môi/răng; chỉ /v/ rung dây thanh",
    ),
  },
  {
    id: "l-r",
    left: { word: "light", ipa: "/laɪt/" },
    right: { word: "right", ipa: "/raɪt/" },
    answer: "right",
    focus: text(
      "/l/ vs /r/ — tongue touches the ridge for /l/ but not for English /r/",
      "/l/ và /r/ — lưỡi chạm lợi với /l/ nhưng không chạm với /r/ tiếng Anh",
    ),
  },
  {
    id: "ch-j",
    left: { word: "cheap", ipa: "/tʃiːp/" },
    right: { word: "jeep", ipa: "/dʒiːp/" },
    answer: "jeep",
    focus: text(
      "/tʃ/ vs /dʒ/ — same affricate shape; /dʒ/ is voiced",
      "/tʃ/ và /dʒ/ — cùng cách tạo âm tắc-xát; /dʒ/ hữu thanh",
    ),
  },
  {
    id: "s-sh",
    left: { word: "sip", ipa: "/sɪp/" },
    right: { word: "ship", ipa: "/ʃɪp/" },
    answer: "ship",
    focus: text(
      "/s/ vs /ʃ/ — air is narrower and farther forward for /s/",
      "/s/ và /ʃ/ — luồng hơi của /s/ hẹp và ở phía trước hơn",
    ),
  },
]);

export const DICTATION_DRILLS: readonly DictationDrill[] = Object.freeze([
  {
    id: "articles-office",
    sentence: "She works at the office on Fridays.",
    skill: "articles",
    hint: text(
      "Listen for small function words, not just the stressed content words.",
      "Hãy nghe cả các từ chức năng nhỏ, không chỉ những từ được nhấn mạnh.",
    ),
  },
  {
    id: "present-perfect-since",
    sentence: "I've lived here since twenty twenty-one.",
    skill: "present-perfect",
    hint: text("Listen for the contracted auxiliary before lived.", "Chú ý trợ động từ rút gọn trước lived."),
  },
  {
    id: "weak-forms-can",
    sentence: "I can meet you after work.",
    skill: "weak-forms",
    hint: text(
      "Can is often reduced in a normal sentence; the main stress falls elsewhere.",
      "Can thường được đọc yếu trong câu bình thường; trọng âm chính nằm ở từ khác.",
    ),
  },
  {
    id: "past-ed",
    sentence: "We finished the project yesterday.",
    skill: "past-endings",
    hint: text(
      "The -ed ending is short; listen for the final consonant cluster.",
      "Đuôi -ed rất ngắn; hãy nghe cụm phụ âm cuối.",
    ),
  },
  {
    id: "linking-an",
    sentence: "Take an umbrella if it rains.",
    skill: "linking",
    hint: text(
      "Take an links smoothly, so the word boundary may be hard to hear.",
      "Take an nối liền mượt nên ranh giới giữa hai từ có thể khó nghe.",
    ),
  },
  {
    id: "going-to",
    sentence: "We're going to leave in ten minutes.",
    skill: "future-going-to",
    hint: text(
      "Focus on the whole chunk going to, not isolated spelling.",
      "Hãy nghe cả cụm going to thay vì cố tách từng chữ.",
    ),
  },
  {
    id: "there-are",
    sentence: "There are a few seats near the window.",
    skill: "quantifiers",
    hint: text(
      "There are and a few contain several weak, short syllables.",
      "There are và a few có nhiều âm tiết ngắn, đọc nhẹ.",
    ),
  },
  {
    id: "reported-speech",
    sentence: "She said she would call me later.",
    skill: "reported-speech",
    hint: text(
      "Listen for would between the two stressed content chunks.",
      "Hãy nghe would nằm giữa hai cụm nội dung được nhấn.",
    ),
  },
]);

export const SHADOWING_DRILLS: readonly ShadowingDrill[] = Object.freeze([
  {
    id: "daily-plan",
    sentence: "I'm going to finish this first, and then I'll call you back.",
    chunks: ["I'm going to finish this first", "and then", "I'll call you back"],
    focus: text(
      "Keep the thought groups smooth; don't give every word equal stress.",
      "Giữ các cụm ý liền mạch; đừng nhấn đều mọi từ.",
    ),
  },
  {
    id: "present-perfect",
    sentence: "I've been working on this since Monday, so I'm nearly done.",
    chunks: ["I've been working on this", "since Monday", "so I'm nearly done"],
    focus: text(
      "Reduce have in I've and keep been unstressed inside the first chunk.",
      "Rút gọn have trong I've và đọc nhẹ been ở cụm đầu.",
    ),
  },
  {
    id: "opinion",
    sentence: "I don't completely agree, but I can see why you think that.",
    chunks: ["I don't completely agree", "but I can see", "why you think that"],
    focus: text(
      "Let agree and see carry the main stress; function words stay lighter.",
      "Để agree và see mang trọng âm chính; các từ chức năng đọc nhẹ hơn.",
    ),
  },
  {
    id: "conditional",
    sentence: "If I had more time, I'd probably learn another language.",
    chunks: ["If I had more time", "I'd probably learn", "another language"],
    focus: text(
      "Use a small pause after the if-clause and keep I'd compact.",
      "Ngắt nhẹ sau mệnh đề if và đọc I'd gọn.",
    ),
  },
  {
    id: "request",
    sentence: "Could you send me the details when you get a chance?",
    chunks: ["Could you send me the details", "when you get a chance"],
    focus: text(
      "Could you often links as one rhythm unit in natural speech.",
      "Could you thường nối thành một đơn vị nhịp trong lời nói tự nhiên.",
    ),
  },
  {
    id: "news-style",
    sentence: "The company has announced a new policy for remote work.",
    chunks: ["The company has announced", "a new policy", "for remote work"],
    focus: text(
      "Keep company and announced prominent while has stays weak.",
      "Nhấn company và announced, còn has đọc nhẹ.",
    ),
  },
]);

export function normalizeDictation(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9'\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Word-level comparison (LCS) so feedback shows which expected words were heard. */
export function compareDictation(answer: unknown, expected: unknown): DictationComparison {
  const actual = normalizeDictation(answer);
  const target = normalizeDictation(expected);
  const expectedTokens = target.split(" ").filter(Boolean);
  const actualTokens = actual.split(" ").filter(Boolean);
  const rows: number[][] = Array.from({ length: expectedTokens.length + 1 }, () =>
    Array<number>(actualTokens.length + 1).fill(0),
  );
  const cell = (i: number, j: number) => rows[i]?.[j] ?? 0;
  for (let i = expectedTokens.length - 1; i >= 0; i -= 1) {
    const row = rows[i];
    if (!row) continue;
    for (let j = actualTokens.length - 1; j >= 0; j -= 1) {
      row[j] =
        expectedTokens[i] === actualTokens[j] ? 1 + cell(i + 1, j + 1) : Math.max(cell(i + 1, j), cell(i, j + 1));
    }
  }
  const matchedExpected = new Set<number>();
  let i = 0;
  let j = 0;
  while (i < expectedTokens.length && j < actualTokens.length) {
    if (expectedTokens[i] === actualTokens[j]) {
      matchedExpected.add(i);
      i += 1;
      j += 1;
    } else if (cell(i + 1, j) >= cell(i, j + 1)) i += 1;
    else j += 1;
  }
  return {
    correct: actual === target,
    tokens: expectedTokens.map((token, index) => ({ expected: token, match: matchedExpected.has(index) })),
  };
}

export function listeningTargetLabel(key: unknown): string {
  const value = String(key ?? "");
  if (value.startsWith("pair:")) {
    const item = MINIMAL_PAIR_DRILLS.find((entry) => `pair:${entry.id}` === value);
    return item ? `${item.left.ipa} ↔ ${item.right.ipa} · ${item.left.word}/${item.right.word}` : value;
  }
  if (value.startsWith("dictation:")) return `Dictation · ${value.slice("dictation:".length).replaceAll("-", " ")}`;
  if (value.startsWith("shadow:")) {
    const item = SHADOWING_DRILLS.find((entry) => `shadow:${entry.id}` === value);
    return item ? `Shadowing · ${item.chunks[0] ?? ""}` : value;
  }
  return value;
}
