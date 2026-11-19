// Pure view-model maths for the Progress screen, ported from progressViewHTML in
// extension/chrome/lib/app-secondary-views.js. Every number comes from the server; nothing here schedules.

export interface WorkloadDay {
  date: string;
  /** Scheduled reviews. */
  count: number;
  plannedNew: number;
}

export interface TodayPlan {
  completedReviews: number;
  introducedNew: number;
  remainingReviews: number;
  plannedNew: number;
  completed: number;
  total: number;
}

export interface ProgressModel {
  dueNow: number;
  reviewsToday: number;
  streakDays: number;
  /** Rounded percentage (0-100) of scored reviews rated Good or Easy in the last 30 days. */
  retentionPercent: number;
  rememberedReviews30: number;
  totalReviews30: number;
  /** False when there is no 30-day sample at all, so the screen shows a dash instead of 0%. */
  hasRetention: boolean;
  workload: WorkloadDay[];
  todayPlan: TodayPlan;
  scheduledReviews7d: number;
  plannedNew7d: number;
  newWaiting: number;
  newDailyLimit: number;
  /** New words waiting that do not fit into the seven-day plan. */
  beyondPlan: number;
  /** Bar-height denominator, at least 1. */
  chartMax: number;
  plannedNewToday: number;
  /** Index of the first workload day with any work, or -1. */
  nextScheduledIndex: number;
  activeWords: number;
  matureWords: number;
  difficultWords: number;
  new7d: number;
  timezone: string;
}

export interface WorkloadDayModel {
  reviews: number;
  plannedNew: number;
  remaining: number;
  isToday: boolean;
  hasProgress: boolean;
  isComplete: boolean;
  todayTotal: number;
  todayCompleted: number;
  displayTotal: number;
  /** Bar height in percent of the chart (0 when empty). */
  barHeight: number;
  /** Completed share of today's bar in percent. */
  progressPercent: number;
}

/** Non-negative finite number, 0 for anything else. */
function amount(value: unknown): number {
  const number = Number(value ?? 0);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

/** First value that is neither null nor undefined (mirrors the extension's `??` chains). */
function firstPresent(...values: unknown[]): unknown {
  return values.find((value) => value !== null && value !== undefined);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function workloadDays(value: unknown): WorkloadDay[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const day = asRecord(item);
    return { date: String(day?.date ?? ""), count: amount(day?.count), plannedNew: amount(day?.planned_new) };
  });
}

export function todayPlanOf(progress: Record<string, unknown>, workload: readonly WorkloadDay[]): TodayPlan {
  const current = asRecord(progress.today_plan);
  const first = workload[0];
  const introducedNew = amount(firstPresent(current?.introduced_new, progress.new_today, 0));
  const completedReviews = amount(
    firstPresent(
      current?.completed_cards,
      current?.completed_reviews,
      Number(progress.reviews_today ?? 0) - introducedNew,
    ),
  );
  const remainingReviews = amount(firstPresent(current?.remaining_cards, current?.remaining_reviews, first?.count, 0));
  const plannedNew = amount(firstPresent(current?.planned_new, first?.plannedNew, 0));
  const completed = amount(firstPresent(current?.completed, completedReviews));
  const total = Math.max(
    completed,
    Number(firstPresent(current?.total, completed + remainingReviews + plannedNew)) || 0,
  );
  return { completedReviews, introducedNew, remainingReviews, plannedNew, completed, total };
}

export function progressModel(progress: Record<string, unknown>): ProgressModel {
  const rateValue = Number(progress.remembered_rate_30d ?? 0) || 0;
  const totalReviews30 = amount(progress.total_reviews_30d);
  const workload = workloadDays(progress.workload);
  const todayPlan = todayPlanOf(progress, workload);
  const newWaiting = amount(progress.new_waiting);
  const plannedNew7d = workload.reduce((sum, day) => sum + day.plannedNew, 0);
  const chartMax = Math.max(
    1,
    ...workload.map((day, index) =>
      index === 0 && todayPlan.total > 0 ? todayPlan.total : day.count + day.plannedNew,
    ),
  );
  return {
    dueNow: amount(progress.due_now),
    reviewsToday: amount(progress.reviews_today),
    streakDays: amount(progress.streak_days),
    retentionPercent: Math.round(rateValue * 100),
    rememberedReviews30: amount(progress.remembered_reviews_30d),
    totalReviews30,
    hasRetention: totalReviews30 > 0 || rateValue > 0,
    workload,
    todayPlan,
    scheduledReviews7d: workload.reduce((sum, day) => sum + day.count, 0),
    plannedNew7d,
    newWaiting,
    newDailyLimit: amount(progress.new_daily_limit),
    beyondPlan: Math.max(0, newWaiting - plannedNew7d),
    chartMax,
    plannedNewToday: workload[0]?.plannedNew ?? 0,
    nextScheduledIndex: workload.findIndex((day) => day.count + day.plannedNew > 0),
    activeWords: amount(progress.active_words),
    matureWords: amount(progress.mature_words),
    difficultWords: amount(progress.difficult_words),
    new7d: amount(progress.new_7d),
    timezone: String(progress.timezone || "UTC"),
  };
}

export function workloadDayModel(
  day: WorkloadDay,
  index: number,
  max: number,
  todayPlan: Pick<TodayPlan, "total" | "completed">,
): WorkloadDayModel {
  const remaining = day.count + day.plannedNew;
  const isToday = index === 0;
  const todayTotal = isToday ? amount(todayPlan.total) : 0;
  const todayCompleted = isToday ? Math.min(todayTotal, amount(todayPlan.completed)) : 0;
  const displayTotal = isToday && todayTotal > 0 ? todayTotal : remaining;
  const hasProgress = isToday && todayTotal > 0;
  return {
    reviews: day.count,
    plannedNew: day.plannedNew,
    remaining,
    isToday,
    hasProgress,
    isComplete: hasProgress && todayCompleted >= todayTotal,
    todayTotal,
    todayCompleted,
    displayTotal,
    barHeight: displayTotal > 0 ? Math.max(10, Math.round((displayTotal / max) * 100)) : 0,
    progressPercent: todayTotal > 0 ? Math.round((todayCompleted / todayTotal) * 100) : 0,
  };
}
