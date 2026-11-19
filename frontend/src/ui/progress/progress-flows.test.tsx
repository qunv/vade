import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../core/api/errors";
import { createI18n } from "../../core/i18n/i18n";
import { fakeAuth, renderApp } from "../../test/fakePlatform";

const en = createI18n("en");
const vi = createI18n("vi");

const overview = (extra: Record<string, unknown> = {}) => ({
  due_now: 0,
  reviews_today: 4,
  streak_days: 6,
  remembered_rate_30d: 0.75,
  remembered_reviews_30d: 3,
  total_reviews_30d: 4,
  active_words: 42,
  mature_words: 7,
  difficult_words: 2,
  new_7d: 5,
  new_waiting: 5,
  new_daily_limit: 3,
  timezone: "Asia/Saigon",
  today_plan: { completed_reviews: 4, introduced_new: 0, remaining_reviews: 2, planned_new: 3, completed: 4, total: 9 },
  workload: [
    { date: "2026-08-10", count: 2, planned_new: 3 },
    { date: "2026-08-11", count: 4, planned_new: 2 },
  ],
  ...extra,
});

function open(data: unknown, locales: string[] = ["en-US"]) {
  const { auth } = fakeAuth("signedIn");
  return renderApp("/progress", auth, locales, (path) => (path.startsWith("/v1/progress/overview") ? data : {}));
}

describe("Progress", () => {
  it("shows the due focus with a study action to /review", async () => {
    const { router } = open(overview({ due_now: 3, workload: [{ date: "2026-08-10", count: 1, planned_new: 0 }] }));
    expect(
      await screen.findByRole("heading", { level: 2, name: en.plural("progress.focusDueTitle", 3) }),
    ).toBeInTheDocument();
    expect(screen.queryByText(en.t("progress.focusClearTitle"))).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: en.t("progress.reviewNow") }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/review"));
  });

  it("shows today's new words as the clear-state focus and links to Today", async () => {
    open(overview());
    expect(
      await screen.findByRole("heading", { level: 2, name: en.plural("progress.focusNewTitle", 3) }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: en.t("progress.todayPlan") })).toHaveAttribute("href", "/home");
  });

  it("is all caught up with nothing scheduled", async () => {
    open(overview({ workload: [], today_plan: undefined, reviews_today: 0 }));
    expect(
      await screen.findByRole("heading", { level: 2, name: en.t("progress.focusClearTitle") }),
    ).toBeInTheDocument();
    expect(screen.getByText(en.t("progress.focusNoUpcoming"))).toBeInTheDocument();
    expect(screen.getByText(en.t("progress.upcoming.emptyTitle"))).toBeInTheDocument();
    expect(screen.getByText(en.t("progress.upcoming.none"))).toBeInTheDocument();
  });

  it("shows retention, streak and attempts from the server", async () => {
    open(overview());
    const stats = await screen.findByRole("list", { name: en.t("progress.summaryA11y") });
    expect(within(stats).getByText("75%")).toBeInTheDocument();
    expect(within(stats).getByText(en.t("progress.retentionSample", { remembered: 3, total: 4 }))).toBeInTheDocument();
    expect(within(stats).getByText("6")).toBeInTheDocument();
  });

  it("shows a dash when there is no retention sample", async () => {
    open(overview({ remembered_rate_30d: 0, total_reviews_30d: 0 }));
    const stats = await screen.findByRole("list", { name: en.t("progress.summaryA11y") });
    expect(within(stats).getByText("—")).toBeInTheDocument();
    expect(within(stats).getByText(en.t("progress.retentionNoSample"))).toBeInTheDocument();
  });

  it("draws the workload bars with the Today progress marker", async () => {
    open(overview());
    const today = await screen.findByRole("listitem", {
      name: en.t("progress.upcoming.todayProgressA11y", { day: "Today", completed: 4, total: 9, reviews: 2, new: 3 }),
    });
    expect(within(today).getByText("4/9")).toBeInTheDocument();
    expect(within(today).getByText("2 rev · 3 new")).toBeInTheDocument();
    expect(today.querySelector("[style*='height: 44%']")).not.toBeNull();
    expect(screen.getByRole("listitem", { name: "Tue: 4 reviews and 2 new words planned" })).toBeInTheDocument();
    expect(screen.getByText("6 reviews scheduled · 5 new words planned")).toBeInTheDocument();
  });

  it("marks Today done when the plan is complete", async () => {
    open(
      overview({
        today_plan: { completed: 10, total: 10, remaining_reviews: 0, planned_new: 0 },
        workload: [{ date: "2026-08-10", count: 0, planned_new: 0 }],
      }),
    );
    expect(await screen.findByText(en.t("progress.upcoming.done"))).toBeInTheDocument();
    expect(screen.getByText(en.t("progress.upcoming.doneToday"))).toBeInTheDocument();
  });

  it("calls out New backlog beyond the seven-day plan", async () => {
    open(
      overview({
        new_waiting: 10,
        new_daily_limit: 1,
        today_plan: undefined,
        workload: Array.from({ length: 7 }, (_, i) => ({ date: `2026-08-${10 + i}`, count: 0, planned_new: 1 })),
      }),
    );
    expect(await screen.findByText(en.plural("progress.upcoming.beyondPlan", 3))).toBeInTheDocument();
  });

  it("shows vocabulary health and the timezone explainer", async () => {
    open(overview());
    expect(await screen.findByRole("heading", { level: 2, name: en.t("progress.healthTitle") })).toBeInTheDocument();
    const health = screen.getAllByRole("list").find((list) => within(list).queryByText(en.t("progress.mature")));
    expect(health).toBeDefined();
    expect(within(health as HTMLElement).getByText("42")).toBeInTheDocument();
    expect(within(health as HTMLElement).getByText("7")).toBeInTheDocument();
    expect(screen.getByText(en.t("progress.timezoneDetail", { timezone: "Asia/Saigon" }))).toBeInTheDocument();
  });

  it("renders in Vietnamese", async () => {
    open(overview({ workload: [] }), ["vi-VN"]);
    expect(await screen.findByRole("heading", { level: 1, name: vi.t("progress.title") })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: vi.t("progress.upcoming.title") })).toBeInTheDocument();
  });

  it("offers a retry when loading fails", async () => {
    let fail = true;
    const { auth } = fakeAuth("signedIn");
    renderApp("/progress", auth, ["en-US"], (path) => {
      if (!path.startsWith("/v1/progress/overview")) return {};
      if (fail) throw new ApiError({ code: "HTTP_503", status: 503 });
      return overview();
    });
    const alert = await screen.findByRole("alert", {}, { timeout: 4000 });
    fail = false;
    fireEvent.click(within(alert).getByRole("button", { name: en.t("common.tryAgain") }));
    expect(await screen.findByRole("heading", { level: 1, name: en.t("progress.title") })).toBeInTheDocument();
  });
});
