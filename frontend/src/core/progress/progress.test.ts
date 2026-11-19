import { describe, expect, it } from "vitest";
import { progressModel, todayPlanOf, workloadDayModel } from "./progress";

const day = (date: string, count: number, plannedNew = 0) => ({ date, count, plannedNew });

describe("progressModel", () => {
  it("reads retention, workload totals and the clear-state plan", () => {
    const model = progressModel({
      remembered_rate_30d: 0.75,
      remembered_reviews_30d: 3,
      total_reviews_30d: 4,
      reviews_today: 4,
      due_now: 0,
      new_waiting: 5,
      new_daily_limit: 3,
      today_plan: {
        completed_reviews: 4,
        introduced_new: 0,
        remaining_reviews: 2,
        planned_new: 3,
        completed: 4,
        total: 9,
      },
      workload: [
        { date: "2026-08-10", count: 2, planned_new: 3 },
        { date: "2026-08-11", count: 4, planned_new: 2 },
      ],
    });
    expect(model.retentionPercent).toBe(75);
    expect(model.hasRetention).toBe(true);
    expect(model.scheduledReviews7d).toBe(6);
    expect(model.plannedNew7d).toBe(5);
    expect(model.plannedNewToday).toBe(3);
    expect(model.nextScheduledIndex).toBe(0);
    expect(model.todayPlan.total).toBe(9);
    expect(model.chartMax).toBe(9);
    expect(model.beyondPlan).toBe(0);
  });

  it("shows no retention without a sample and tolerates garbage", () => {
    const model = progressModel({ workload: "nope", due_now: -3, streak_days: "x", timezone: "" });
    expect(model.hasRetention).toBe(false);
    expect(model.workload).toEqual([]);
    expect(model.dueNow).toBe(0);
    expect(model.streakDays).toBe(0);
    expect(model.timezone).toBe("UTC");
    expect(model.chartMax).toBe(1);
    expect(model.nextScheduledIndex).toBe(-1);
  });

  it("puts New words into the plan without inventing review dates", () => {
    const model = progressModel({
      new_waiting: 8,
      new_daily_limit: 3,
      workload: [
        { date: "2026-08-10", count: 0, planned_new: 3 },
        { date: "2026-08-11", count: 0, planned_new: 3 },
        { date: "2026-08-12", count: 0, planned_new: 2 },
      ],
    });
    expect(model.plannedNew7d).toBe(8);
    expect(model.plannedNewToday).toBe(3);
    expect(model.beyondPlan).toBe(0);
    expect(model.scheduledReviews7d).toBe(0);
  });

  it("only reports New backlog that exceeds seven-day capacity", () => {
    const model = progressModel({
      new_waiting: 10,
      new_daily_limit: 1,
      workload: Array.from({ length: 7 }, (_, i) => ({ date: `2026-08-1${i}`, count: 0, planned_new: 1 })),
    });
    expect(model.plannedNew7d).toBe(7);
    expect(model.beyondPlan).toBe(3);
  });
});

describe("todayPlanOf", () => {
  it("does not inflate Today progress from repeated review attempts", () => {
    const plan = todayPlanOf(
      {
        reviews_today: 31,
        new_today: 10,
        today_plan: {
          completed_cards: 9,
          remaining_cards: 1,
          completed_reviews: 9,
          introduced_new: 10,
          remaining_reviews: 1,
          planned_new: 0,
          completed: 9,
          total: 10,
        },
      },
      [day("2026-08-15", 1)],
    );
    expect(plan.completed).toBe(9);
    expect(plan.total).toBe(10);
  });

  it("derives a plan from workload and counters when the server sends none", () => {
    const plan = todayPlanOf({ reviews_today: 5, new_today: 2 }, [day("2026-08-10", 3, 1)]);
    expect(plan).toEqual({
      completedReviews: 3,
      introducedNew: 2,
      remainingReviews: 3,
      plannedNew: 1,
      completed: 3,
      total: 7,
    });
  });

  it("never lets total fall below completed", () => {
    const plan = todayPlanOf({ today_plan: { completed: 10, total: 4 } }, []);
    expect(plan.total).toBe(10);
  });
});

describe("workloadDayModel", () => {
  it("marks Today complete while keeping the bar visible", () => {
    const m = workloadDayModel(day("2026-08-10", 0), 0, 10, { completed: 10, total: 10 });
    expect(m.hasProgress).toBe(true);
    expect(m.isComplete).toBe(true);
    expect(m.barHeight).toBe(100);
    expect(m.progressPercent).toBe(100);
  });

  it("computes the completed share of Today and caps it at the total", () => {
    const m = workloadDayModel(day("2026-08-10", 2, 3), 0, 9, { completed: 4, total: 9 });
    expect(m.progressPercent).toBe(44);
    expect(m.isComplete).toBe(false);
    expect(workloadDayModel(day("d", 0), 0, 5, { completed: 99, total: 5 }).todayCompleted).toBe(5);
  });

  it("scales later days against the maximum with a 10% floor and hides empty bars", () => {
    expect(workloadDayModel(day("2026-08-11", 4, 2), 1, 9, { completed: 0, total: 9 }).barHeight).toBe(67);
    expect(workloadDayModel(day("2026-08-11", 1), 1, 100, { completed: 0, total: 0 }).barHeight).toBe(10);
    const empty = workloadDayModel(day("2026-08-11", 0), 1, 9, { completed: 0, total: 9 });
    expect(empty.barHeight).toBe(0);
    expect(empty.hasProgress).toBe(false);
  });
});
