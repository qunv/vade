import { describe, expect, it } from "vitest";
import type { HomeSnapshot } from "../api/vade";
import type { StudySessionStatus } from "../study/session";
import { buildTodayModel } from "./today-model";

const home = (overrides: Partial<HomeSnapshot> = {}): HomeSnapshot => ({
  due_count: 0,
  new_count: 0,
  new_available: 0,
  introduced_today: 0,
  preferences: { new_cards_per_day: 10 },
  recent: [],
  ...overrides,
});

const session = (total: number, remaining: number): StudySessionStatus => ({
  index: total - remaining,
  total,
  current: total - remaining + 1,
  remaining,
  dueCount: total,
  newAvailable: 0,
  completed: false,
  source: "study",
  stats: {
    answered: total - remaining,
    again: 0,
    hard: 0,
    good: total - remaining,
    easy: 0,
    hintsUsed: 0,
    newIntroduced: 0,
    durationMs: 60_000,
  },
});

describe("buildTodayModel", () => {
  it("resumes an unfinished session before anything else", () => {
    const model = buildTodayModel(home({ due_count: 5 }), session(6, 2), null);
    expect(model.mode).toBe("resume");
    expect(model.primaryAction).toMatchObject({ to: "/review", startDue: false, label: { key: "study.continue" } });
    expect(model.metrics.map((m) => m.value)).toEqual(["2", "4/6"]);
    expect(model.focusCopy).toEqual({ key: "home.resumeCopy", params: { remaining: 2, total: 6 } });
  });

  it("starts a due-only session when reviews are waiting", () => {
    const model = buildTodayModel(home({ due_count: 3, new_available: 2 }), null, null);
    expect(model.mode).toBe("due");
    expect(model.primaryAction?.startDue).toBe(true);
    expect(model.headline).toEqual({ key: "home.dueReady", count: 3 });
    expect(model.commitment?.text).toMatchObject({ key: "home.dueCommitment", count: 3 });
    expect(model.commitment?.minutes).toBeGreaterThan(0);
  });

  it("offers new words with the daily quota once reviews are clear", () => {
    const model = buildTodayModel(home({ new_available: 4, introduced_today: 6, new_count: 4 }), null, null);
    expect(model.mode).toBe("new");
    expect(model.headline).toEqual({ key: "home.today" });
    expect(model.commitment?.text).toMatchObject({ key: "home.newCommitment", count: 4 });
    expect(model.metrics).toEqual([{ value: "6/10", label: { key: "home.newStudiedToday" } }]);
  });

  it("distinguishes a first visit from a finished day", () => {
    expect(buildTodayModel(home(), null, null)).toMatchObject({
      mode: "empty",
      firstUse: true,
      primaryAction: { to: "/reading" },
    });
    const done = buildTodayModel(home({ introduced_today: 2 }), null, null);
    expect(done).toMatchObject({ mode: "complete", firstUse: false, primaryAction: null });
  });
});
