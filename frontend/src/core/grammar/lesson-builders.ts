import type {
  GrammarComparison,
  GrammarComparisonSide,
  GrammarForm,
  GrammarLesson,
  GrammarMistake,
  GrammarQuickCheck,
  GrammarUse,
  LocalizedText,
} from "./types";

export const text = (en: string, vi: string): LocalizedText => Object.freeze({ en, vi });
export const form = (
  label: LocalizedText,
  formula: string,
  example: string,
  note: LocalizedText | null = null,
): GrammarForm => Object.freeze({ label, formula, example, note });
export const use = (title: LocalizedText, copy: LocalizedText, example: string): GrammarUse =>
  Object.freeze({ title, copy, example });
export const compare = (
  title: LocalizedText,
  left: GrammarComparisonSide,
  right: GrammarComparisonSide,
  rule: LocalizedText,
): GrammarComparison => Object.freeze({ title, left, right, rule });
export const mistake = (wrong: string, right: string, why: LocalizedText): GrammarMistake =>
  Object.freeze({ wrong, right, why });
export const quickCheck = (prompt: LocalizedText, answer: string, why: LocalizedText): GrammarQuickCheck =>
  Object.freeze({ prompt, answer, why });

export interface LessonOptions {
  readonly heroFormula?: string;
  readonly aliases?: readonly string[];
  readonly forms?: readonly GrammarForm[];
  readonly uses?: readonly GrammarUse[];
  readonly markers?: readonly string[];
  readonly comparisons?: readonly GrammarComparison[];
  readonly mistakes?: readonly GrammarMistake[];
  readonly notes?: readonly LocalizedText[];
  readonly quickCheck?: GrammarQuickCheck | null;
}

export const lesson = (mentalModel: LocalizedText, options: LessonOptions = {}): GrammarLesson =>
  Object.freeze({
    mentalModel,
    heroFormula: options.heroFormula || "",
    aliases: Object.freeze(options.aliases || []),
    forms: Object.freeze(options.forms || []),
    uses: Object.freeze(options.uses || []),
    markers: Object.freeze(options.markers || []),
    comparisons: Object.freeze(options.comparisons || []),
    mistakes: Object.freeze(options.mistakes || []),
    notes: Object.freeze(options.notes || []),
    quickCheck: options.quickCheck || null,
  });
