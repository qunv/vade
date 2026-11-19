// The decision logic of extension/chrome/app.js renderHome(), without markup.
// Returns i18n keys and params so the UI renders in the active language.
import type { HomeSnapshot } from "../api/vade";
import type { StudySessionStatus, StudySummary } from "../study/session";
import { estimateStudyMinutes } from "./today";

export type TodayMode = "resume" | "due" | "new" | "empty" | "complete";

export interface Text {
  readonly key: string;
  readonly params?: Readonly<Record<string, string | number>>;
  /** Use plural selection with this count. */
  readonly count?: number;
}

export interface TodayModel {
  readonly mode: TodayMode;
  readonly firstUse: boolean;
  readonly headline: Text;
  readonly supporting: Text;
  readonly focusEyebrow: Text;
  readonly focusTitle: Text;
  readonly focusCopy: Text;
  /** Null when there is nothing to start (mode "complete"). */
  readonly primaryAction: {
    readonly label: Text;
    readonly to: "/review" | "/reading";
    readonly startDue: boolean;
  } | null;
  readonly commitment: { readonly text: Text; readonly minutes: number } | null;
  readonly metrics: readonly { readonly value: string; readonly label: Text }[];
}

export function buildTodayModel(
  home: HomeSnapshot,
  session: StudySessionStatus | null,
  lastSummary: StudySummary | null,
): TodayModel {
  const due = home.due_count;
  const newAvailable = home.new_available;
  const introducedToday = home.introduced_today;
  const dailyLimit = Number(home.preferences?.new_cards_per_day || 0);
  const active = Boolean(session && session.remaining > 0 && session.total > 0);
  const firstUse =
    !active &&
    due === 0 &&
    newAvailable === 0 &&
    home.new_count === 0 &&
    introducedToday === 0 &&
    home.recent.length === 0 &&
    !lastSummary;
  const mode: TodayMode = active
    ? "resume"
    : due > 0
      ? "due"
      : newAvailable > 0
        ? "new"
        : firstUse
          ? "empty"
          : "complete";
  const total = active && session ? session.total : 0;
  const remaining = active && session ? session.remaining : 0;
  const done = Math.max(0, total - remaining);

  const commitmentCount = mode === "resume" ? remaining : mode === "due" ? due : mode === "new" ? newAvailable : 0;
  const minutes = estimateStudyMinutes({
    count: commitmentCount,
    mode: mode === "new" ? "new" : "review",
    sessionStatus: active ? session : null,
    lastSummary,
  });
  const commitment: Text | null =
    mode === "resume"
      ? { key: "home.resumeCommitment", params: { count: remaining } }
      : mode === "due"
        ? { key: "home.dueCommitment", count: due, params: { count: due } }
        : mode === "new"
          ? { key: "home.newCommitment", count: newAvailable, params: { count: newAvailable } }
          : null;

  const metrics: { value: string; label: Text }[] =
    mode === "resume"
      ? [
          { value: String(remaining), label: { key: "home.cardsLeft" } },
          { value: `${done}/${total}`, label: { key: "home.sessionDone" } },
        ]
      : mode === "due"
        ? [
            { value: String(due), label: { key: "home.dueNow" } },
            ...(newAvailable > 0 ? [{ value: String(newAvailable), label: { key: "home.newAfterReviews" } }] : []),
          ]
        : mode === "new"
          ? [
              { value: String(newAvailable), label: { key: "home.newAvailable" } },
              ...(dailyLimit > 0
                ? [{ value: `${introducedToday}/${dailyLimit}`, label: { key: "home.newStudiedToday" } }]
                : []),
            ]
          : introducedToday > 0
            ? [{ value: String(introducedToday), label: { key: "home.newStudiedToday" } }]
            : [];

  const headline: Text = firstUse
    ? { key: "home.firstHeadline" }
    : active
      ? { key: "home.resumeHeadline" }
      : due
        ? { key: "home.dueReady", count: due }
        : newAvailable
          ? { key: "home.newReady", count: newAvailable }
          : { key: "home.caughtUp" };
  const supporting: Text = active
    ? { key: "home.resumeSupport", params: { done, total } }
    : { key: due ? "home.supportDue" : newAvailable ? "home.supportNew" : "home.supportNone" };
  const focusEyebrow: Text = {
    key: firstUse ? "home.firstEyebrow" : mode === "complete" ? "home.completeEyebrow" : "home.nextStep",
  };
  const focusTitle: Text = {
    key: firstUse
      ? "home.firstTitle"
      : mode === "resume"
        ? "home.resumeTitle"
        : mode === "complete"
          ? "home.completeTitle"
          : mode === "new"
            ? "home.newCoreTitle"
            : "home.studyWhatMatters",
  };
  const focusCopy: Text = firstUse
    ? { key: "home.firstCopy" }
    : mode === "resume"
      ? { key: "home.resumeCopy", params: { remaining, total } }
      : { key: mode === "complete" ? "home.completeCopy" : mode === "new" ? "home.newCoreCopy" : "home.studyCopy" };
  const primaryAction =
    mode === "complete"
      ? null
      : {
          label: {
            key: firstUse
              ? "home.firstAction"
              : mode === "resume"
                ? "study.continue"
                : mode === "new"
                  ? "study.learnNew"
                  : "study.startReviews",
          },
          to: firstUse ? ("/reading" as const) : ("/review" as const),
          startDue: mode === "due",
        };

  return {
    mode,
    firstUse,
    headline,
    supporting,
    focusEyebrow,
    focusTitle,
    focusCopy,
    primaryAction,
    commitment: commitment ? { text: commitment, minutes } : null,
    metrics,
  };
}
