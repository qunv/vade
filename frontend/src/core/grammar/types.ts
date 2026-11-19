/** A string with an English and a Vietnamese rendering. */
export interface LocalizedText {
  readonly en: string;
  readonly vi: string;
}

export type GrammarLocale = "en" | "vi";

export interface GrammarForm {
  readonly label: LocalizedText;
  readonly formula: string;
  readonly example: string;
  readonly note: LocalizedText | null;
}

export interface GrammarUse {
  readonly title: LocalizedText;
  readonly copy: LocalizedText;
  readonly example: string;
}

export interface GrammarComparisonSide {
  readonly label: string;
  readonly example: string;
  readonly meaning: LocalizedText;
}

export interface GrammarComparison {
  readonly title: LocalizedText;
  readonly left: GrammarComparisonSide;
  readonly right: GrammarComparisonSide;
  readonly rule: LocalizedText;
}

export interface GrammarMistake {
  readonly wrong: string;
  readonly right: string;
  readonly why: LocalizedText;
}

export interface GrammarQuickCheck {
  readonly prompt: LocalizedText;
  readonly answer: string;
  readonly why: LocalizedText;
}

export interface GrammarLesson {
  readonly mentalModel: LocalizedText;
  readonly heroFormula: string;
  readonly aliases: readonly string[];
  readonly forms: readonly GrammarForm[];
  readonly uses: readonly GrammarUse[];
  readonly markers: readonly string[];
  readonly comparisons: readonly GrammarComparison[];
  readonly mistakes: readonly GrammarMistake[];
  readonly notes: readonly LocalizedText[];
  readonly quickCheck: GrammarQuickCheck | null;
}

/** Extra content merged into an existing deep lesson (see `completeDeepLessons`). */
export interface GrammarLessonCompletion {
  readonly uses?: readonly GrammarUse[];
  readonly comparisons?: readonly GrammarComparison[];
  readonly mistakes?: readonly GrammarMistake[];
  readonly quickCheck?: GrammarQuickCheck;
}

export type GrammarLessonMap = Readonly<Record<string, GrammarLesson>>;
