import type { LibraryItem } from "../api/library";
import { rankByMistakes, type MistakeSummary } from "../learning/signals";
import { normalizePracticeAnswer } from "../practice/practice";
import type { CardType, ReviewCard } from "../study/review";

export interface GameItem {
  id: string;
  term: string;
  meaning: string;
  prompt: string;
  partOfSpeech: string;
  promptKind: "meaning" | "cloze" | "intro";
  givenLetters: number;
  grading: "fsrs-full" | "new" | "practice";
  cardId?: string;
  scheduleVersion?: number;
  cardType?: CardType;
  userVocabularyId?: string;
}

export interface GameResult {
  itemId: string;
  outcome: "correct" | "slip" | "assisted" | "revealed" | "escaped";
  misses: { at: number; key: string }[];
  hintLevel: number;
  keys: string;
  durationMs: number;
  answeredAt: string;
  clientReviewId: string;
  imeAffected: boolean;
  override?: "guessed" | "typo" | "wrong-word";
  meaningReview?: { rating: 1 | 3; reviewedAt: string };
}

export const WAVE_SIZE = 8;
export const GAME_LIMIT = 30;

export function recallKey(term: string): string {
  return `recall:${term.trim().toLocaleLowerCase()}`;
}

const separator = (key: string) => /^[- '’]$/u.test(key);
const normalize = (value?: string | null) => (value ?? "").normalize("NFKC").trim();
const letters = /[\p{L}\p{N}]/u;

// The flight input handles letters, digits and optional word separators. Leave symbols and
// sentences with punctuation to Study so a card never gets stuck on an untypeable character.
function playableTerm(value?: string | null): string | null {
  const term = normalize(value);
  if (!/^[\p{Script=Latin}0-9]+(?:[- '’]+[\p{Script=Latin}0-9]+)*$/u.test(term)) return null;
  return term;
}

function termPattern(term: string): RegExp {
  const escaped = term.split(/[- '’]+/u).join("[- '’]*");
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "giu");
}

function validCloze(context: string, term: string): string | null {
  const prompt = context.replace(termPattern(term), "______");
  if (prompt === context || !letters.test(prompt)) return null;
  // A remaining word such as “changes” also gives away “change”.
  return prompt.toLowerCase().includes(term.toLowerCase()) ? null : prompt;
}

function vocabularyItem(
  id: string,
  row: Pick<ReviewCard, "display_text" | "custom_meaning" | "primary_meaning" | "part_of_speech" | "source_language">,
): GameItem | null {
  if (row.source_language && !/^en(?:-|$)/i.test(row.source_language)) return null;
  const term = playableTerm(row.display_text);
  if (!term) return null;
  const meaning = normalize(row.custom_meaning) || normalize(row.primary_meaning);
  return {
    id,
    term,
    meaning,
    prompt: meaning,
    partOfSpeech: normalize(row.part_of_speech),
    grading: "practice",
    promptKind: "meaning",
    givenLetters: Number(term.length > 1),
  };
}

function viableMeaning(item: GameItem): boolean {
  return letters.test(item.meaning) && !termPattern(item.term).test(item.meaning);
}

function dueItem(card: ReviewCard): GameItem | null {
  const item = vocabularyItem(card.card_id, card);
  if (!item || !card.card_id) return null;
  const type = card.card_type ?? "RECALL_MEANING";
  if (type !== "RECALL_TERM" && type !== "CLOZE" && type !== "RECALL_MEANING") return null;
  if (termPattern(item.term).test(item.partOfSpeech)) return null;
  if (type === "CLOZE") {
    const cloze = validCloze(normalize(card.context_sentence), item.term);
    if (!cloze) return null;
    item.promptKind = "cloze";
    item.prompt = cloze;
  } else if (!viableMeaning(item)) return null;
  if (type !== "RECALL_MEANING") {
    if (!Number.isInteger(card.schedule_version) || card.schedule_version < 1) return null;
    item.grading = "fsrs-full";
    item.givenLetters = 0;
  }
  return {
    ...item,
    cardId: card.card_id,
    scheduleVersion: card.schedule_version,
    cardType: type,
    userVocabularyId: card.user_vocabulary_id,
  };
}

export function composeWaves(
  cards: readonly ReviewCard[],
  library: readonly LibraryItem[] = [],
  mistakes: readonly MistakeSummary[] = [],
): GameItem[][] {
  const due = cards.filter((c) => !c.is_new);
  const candidates = due.map(dueItem).filter((x): x is GameItem => !!x);
  // Prefer the scheduled direction if multiple cards for the same word are due.
  // Seeing its answer in one cloud would invalidate a subsequent recall in this session.
  candidates.sort((a, b) => Number(b.grading === "fsrs-full") - Number(a.grading === "fsrs-full"));
  const used = new Set<string>();
  const items: GameItem[] = [];
  function claim(item: GameItem): boolean {
    const key = recallKey(item.term);
    if (used.has(key)) return false;
    used.add(key);
    return true;
  }
  for (const item of candidates) {
    if (items.length >= GAME_LIMIT) break;
    if (claim(item)) items.push(item);
  }

  // Fill only the last wave, including one wave for an empty due queue.
  const limit = Math.min(GAME_LIMIT, Math.max(1, Math.ceil(items.length / WAVE_SIZE)) * WAVE_SIZE);
  for (const card of due) {
    if (!card.source_language || /^en(?:-|$)/i.test(card.source_language)) used.add(recallKey(card.display_text ?? ""));
  }
  const recalls: GameItem[] = [];
  const newWords: GameItem[] = [];
  function addNew(item: GameItem) {
    if (items.length + recalls.length + 2 > limit || !claim(item)) return;
    items.push({
      ...item,
      id: `intro:${item.id}`,
      promptKind: "intro",
      givenLetters: item.term.length,
      grading: "practice",
      cardId: undefined,
      scheduleVersion: undefined,
    });
    recalls.push(item);
  }
  // The study queue supplies the new cards available under the learner's daily limit.
  for (const card of cards) {
    if (!card.is_new) continue;
    const item = vocabularyItem(`new:${card.card_id}`, card);
    if (!item || !viableMeaning(item)) continue;
    const canIntroduce =
      (card.card_type ?? "RECALL_MEANING") === "RECALL_MEANING" &&
      !!card.card_id &&
      Number.isInteger(card.schedule_version) &&
      card.schedule_version > 0;
    item.userVocabularyId = card.user_vocabulary_id;
    if (canIntroduce) {
      addNew({ ...item, grading: "new", cardId: card.card_id, scheduleVersion: card.schedule_version });
    } else {
      newWords.push(item);
    }
  }
  const sorted = library
    .filter((x) => !x.archived_at && x.learning_state !== "DUE")
    .sort((a, b) => (a.next_due_at || a.due_at || "~").localeCompare(b.next_due_at || b.due_at || "~"));
  const ranked = rankByMistakes(
    sorted,
    mistakes.filter((m) => !m.domain || m.domain === "VOCABULARY"),
    (x) => recallKey(x.display_text ?? ""),
  );
  for (const row of ranked) {
    if (items.length + recalls.length >= limit) break;
    const item = vocabularyItem(`library:${row.id}`, row);
    if (!item || !viableMeaning(item)) continue;
    item.userVocabularyId = row.id;
    if (row.learning_state === "NEW") newWords.push(item);
    else if (claim(item)) items.push(item);
  }
  for (const item of newWords) addNew(item);
  items.push(...recalls);
  // Distribute ungraded items throughout the session. Preserve their order so
  // every intro appears before its matching recall, even across a wave boundary.
  const practice = items.filter((item) => item.grading !== "fsrs-full");
  const graded = items.filter((item) => item.grading === "fsrs-full");
  const mixed: GameItem[] = [];
  let nextPractice = 0;
  let nextGraded = 0;
  for (let slot = 1; slot <= items.length; slot++) {
    const wantsPractice = Math.floor((slot * practice.length) / items.length) > nextPractice;
    const item = wantsPractice ? practice[nextPractice++] : graded[nextGraded++];
    if (item) mixed.push(item);
  }
  const waves: GameItem[][] = [];
  for (let i = 0; i < mixed.length; i += WAVE_SIZE) waves.push(mixed.slice(i, i + WAVE_SIZE));
  return waves;
}

export interface FlightTarget {
  item: GameItem;
  filled: number;
  hintLevel: number;
  shown: number;
  misses: GameResult["misses"];
  keys: string;
  imeAffected: boolean;
  imeWarning: boolean;
  cleanKeys: number;
  quietUntil: number;
  copying: boolean;
  outcome: GameResult["outcome"] | null;
}

export function startTarget(item: GameItem): FlightTarget {
  return {
    item,
    filled: 0,
    hintLevel: 0,
    shown: item.givenLetters,
    misses: [],
    keys: "",
    imeAffected: false,
    imeWarning: false,
    cleanKeys: 0,
    quietUntil: 0,
    copying: false,
    outcome: null,
  };
}

export function markIme(state: FlightTarget): FlightTarget {
  return state.outcome ? state : { ...state, imeAffected: true, imeWarning: true, cleanKeys: 0 };
}

export function deleteInput(state: FlightTarget, nowMs: number): FlightTarget {
  return state.imeAffected && !state.outcome ? { ...state, quietUntil: nowMs + 150 } : state;
}

export function giveUpTarget(state: FlightTarget): FlightTarget {
  return state.outcome || state.copying ? state : { ...state, copying: true, shown: state.item.term.length };
}

export function escapeTarget(state: FlightTarget): FlightTarget {
  return state.outcome ? state : { ...state, outcome: state.copying ? "revealed" : "escaped" };
}

function afterSeparators(term: string, from: number) {
  let pos = from;
  while (pos < term.length && separator(term.charAt(pos))) pos++;
  return pos;
}

export function hintTarget(state: FlightTarget): FlightTarget {
  if (state.outcome || state.copying || state.item.promptKind === "intro") return state;
  const next = afterSeparators(state.item.term, Math.max(state.filled, state.shown)) + 1;
  if (next >= state.item.term.length) return state;
  return { ...state, hintLevel: state.hintLevel + 1, shown: next };
}

export function typeLetter(state: FlightTarget, input: string, nowMs: number): FlightTarget {
  const key = input.normalize("NFKC");
  if (state.outcome || [...key].length !== 1) return state;
  const term = state.item.term;
  const at = afterSeparators(term, state.filled);
  // Bound evidence even for an arbitrarily long copy/retry. Grading never depends on the log.
  const keys = state.keys.length < 512 ? state.keys + key : state.keys;
  if (separator(key)) return at > state.filled ? { ...state, filled: at, keys } : state;
  if (normalizePracticeAnswer(term.charAt(at)) !== normalizePracticeAnswer(key)) {
    if (key.charCodeAt(0) > 127) return markIme({ ...state, keys });
    if (state.copying || (state.imeAffected && nowMs < state.quietUntil)) return { ...state, keys };
    const misses = [...state.misses, { at, key }];
    const next = { ...state, keys, misses, cleanKeys: 0 };
    return misses.length >= 3 ? giveUpTarget(next) : next;
  }
  const filled = at + 1;
  const cleanKeys = /^[a-z0-9]$/i.test(key) ? state.cleanKeys + 1 : 0;
  const next = { ...state, keys, filled, cleanKeys, imeWarning: state.imeWarning && cleanKeys < 4 };
  if (filled < term.length) return next;
  if (state.copying) return { ...next, outcome: "revealed" };
  if (state.hintLevel || state.misses.length >= 2) return { ...next, outcome: "assisted" };
  return { ...next, outcome: state.misses.length ? "slip" : "correct" };
}

export function finishResult(
  state: FlightTarget,
  durationMs: number,
  answeredAt = new Date().toISOString(),
  clientReviewId: string = crypto.randomUUID(),
): GameResult {
  if (!state.outcome) throw new Error("Target is still active");
  return {
    itemId: state.item.id,
    outcome: state.outcome,
    misses: state.misses,
    hintLevel: state.hintLevel,
    keys: state.keys,
    durationMs: Math.max(0, Math.round(durationMs)),
    answeredAt,
    clientReviewId,
    imeAffected: state.imeAffected,
  };
}

export function finalRating(item: GameItem, result: GameResult): 1 | 2 | 3 | null {
  if (item.id !== result.itemId) return null;
  if (item.grading === "new") {
    const rating = result.meaningReview?.rating;
    return rating === 1 || rating === 3 ? rating : null;
  }
  if (item.grading !== "fsrs-full" || result.imeAffected || result.outcome === "escaped") return null;
  if (result.outcome === "revealed" || result.override === "guessed") return 1;
  if (result.outcome === "slip") {
    if (result.override === "typo") return 2;
    if (result.override === "wrong-word") return 1;
    return null;
  }
  return result.outcome === "assisted" ? 2 : 3;
}

export function practiceCorrect(item: GameItem, result: GameResult): boolean | null {
  if (
    item.id !== result.itemId ||
    (item.grading !== "practice" && (item.grading !== "new" || finalRating(item, result) !== null)) ||
    item.promptKind === "intro" ||
    result.imeAffected ||
    result.outcome === "escaped"
  )
    return null;
  if (result.outcome === "slip") {
    if (result.override === "typo") return true;
    if (result.override === "wrong-word") return false;
    return null;
  }
  return result.outcome !== "revealed";
}
