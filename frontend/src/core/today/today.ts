const DEFAULT_REVIEW_MS = 30_000;
const DEFAULT_NEW_MS = 45_000;
const MIN_CARD_MS = 12_000;
const MAX_CARD_MS = 90_000;

/** Either a live session status (`stats`) or a finished-session summary (`total`, `durationMs`). */
export interface StudyPaceEvidence {
  readonly stats?: { readonly answered?: number; readonly durationMs?: number };
  readonly total?: number;
  readonly durationMs?: number;
}

export interface EstimateStudyMinutesInput {
  readonly count?: number;
  readonly mode?: "review" | "new";
  readonly sessionStatus?: StudyPaceEvidence | null;
  readonly lastSummary?: StudyPaceEvidence | null;
}

export function estimateStudyMinutes({
  count = 0,
  mode = "review",
  sessionStatus = null,
  lastSummary = null,
}: EstimateStudyMinutesInput = {}): number {
  const cards = Math.max(0, Number(count) || 0);
  if (cards === 0) return 0;
  const perCardMs =
    observedPerCardMs(sessionStatus) ??
    observedPerCardMs(lastSummary) ??
    (mode === "new" ? DEFAULT_NEW_MS : DEFAULT_REVIEW_MS);
  const bounded = Math.max(MIN_CARD_MS, Math.min(MAX_CARD_MS, perCardMs));
  return Math.max(1, Math.ceil((cards * bounded) / 60_000));
}

function observedPerCardMs(value: StudyPaceEvidence | null | undefined): number | null {
  const answered = Number(value?.stats?.answered ?? value?.total ?? 0);
  const durationMs = Number(value?.stats?.durationMs ?? value?.durationMs ?? 0);
  if (answered < 2 || durationMs <= 0) return null;
  return durationMs / answered;
}
