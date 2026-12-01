import type { GameItem } from "../../core/game/game";

// Familiarisation words from the Vade everyday topic. These targets never enter the review service.
const samples = [
  ["borrow", "mượn"],
  ["afford", "có đủ khả năng chi trả"],
  ["depend", "phụ thuộc"],
  ["notice", "nhận thấy"],
  ["prefer", "thích hơn"],
  ["remind", "nhắc nhở"],
  ["hesitate", "do dự"],
  ["schedule", "lịch trình"],
] as const;

export const trainingWave: GameItem[] = samples.map(([term, meaning]) => ({
  id: "training-" + term,
  term,
  meaning,
  prompt: meaning,
  partOfSpeech: "",
  promptKind: "intro",
  grading: "practice",
  givenLetters: term.length,
}));
