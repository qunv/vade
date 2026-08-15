package app

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
)

type fakeProgressRepo struct {
	metrics    model.ProgressMetrics
	todayState model.ProgressTodayState
	activity   []string
	workload   []model.ProgressWorkloadDay
}

func (f *fakeProgressRepo) GetProgressMetrics(context.Context, uuid.UUID, time.Time, time.Time, time.Time, time.Time) (model.ProgressMetrics, error) {
	return f.metrics, nil
}
func (f *fakeProgressRepo) GetTodayProgressState(context.Context, uuid.UUID, time.Time, time.Time) (model.ProgressTodayState, error) {
	return f.todayState, nil
}
func (f *fakeProgressRepo) GetReviewActivityDates(context.Context, uuid.UUID, time.Time, string) ([]string, error) {
	return f.activity, nil
}
func (f *fakeProgressRepo) GetProgressWorkload(context.Context, uuid.UUID, time.Time, time.Time, string) ([]model.ProgressWorkloadDay, error) {
	return f.workload, nil
}

type progressStudyRepo struct {
	timezone string
	prefs    model.LearningPreferences
	found    bool
	counts   model.StudyCounts
}

func (f *progressStudyRepo) GetLearningPreferences(context.Context, uuid.UUID) (model.LearningPreferences, bool, error) {
	return f.prefs, f.found, nil
}
func (f *progressStudyRepo) UpsertLearningPreferences(context.Context, uuid.UUID, model.LearningPreferences) (model.LearningPreferences, error) {
	panic("unused")
}
func (f *progressStudyRepo) GetStudyTimezone(context.Context, uuid.UUID) (string, error) {
	return f.timezone, nil
}
func (f *progressStudyRepo) GetStudyCounts(context.Context, uuid.UUID, time.Time, time.Time) (model.StudyCounts, error) {
	return f.counts, nil
}
func (f *progressStudyRepo) GetNewCards(context.Context, uuid.UUID, int) ([]model.DueCard, error) {
	panic("unused")
}

func TestProgressOverviewCalculatesRateStreakAndSevenDayWorkload(t *testing.T) {
	repo := &fakeProgressRepo{metrics: model.ProgressMetrics{DueNow: 2, ReviewsToday: 11, NewToday: 7, RememberedReviews30: 8, TotalReviews30: 10}, todayState: model.ProgressTodayState{CompletedCards: 7}, activity: []string{"2026-08-09", "2026-08-08", "2026-08-07"}, workload: []model.ProgressWorkloadDay{{Date: "2026-08-10", Count: 3}}}
	svc := NewProgressService(repo, &progressStudyRepo{timezone: "Asia/Bangkok", found: true, prefs: DefaultLearningPreferences(), counts: model.StudyCounts{NewCount: 12, IntroducedToday: 7}})
	now := time.Date(2026, 8, 9, 14, 0, 0, 0, time.UTC)
	overview, err := svc.Overview(context.Background(), uuid.New(), now)
	if err != nil {
		t.Fatal(err)
	}
	if overview.RememberedRate30 != 0.8 || overview.RememberedReviews30 != 8 || overview.TotalReviews30 != 10 || overview.StreakDays != 3 || len(overview.Workload) != 7 || overview.NewWaiting != 12 || overview.NewAvailableToday != 3 || overview.NewDailyLimit != 10 {
		t.Fatalf("overview=%+v", overview)
	}
	if overview.Workload[0].PlannedNew != 3 || overview.Workload[1].Date != "2026-08-10" || overview.Workload[1].Count != 3 || overview.Workload[1].PlannedNew != 9 {
		t.Fatalf("workload=%+v", overview.Workload)
	}
	if overview.TodayPlan.CompletedCards != 7 || overview.TodayPlan.RemainingCards != 0 || overview.TodayPlan.IntroducedNew != 7 || overview.TodayPlan.PlannedNew != 3 || overview.TodayPlan.Completed != 7 || overview.TodayPlan.Total != 10 {
		t.Fatalf("today_plan=%+v", overview.TodayPlan)
	}
}

func TestBuildTodayPlanTracksUniqueCardsInsteadOfReviewAttempts(t *testing.T) {
	partial := buildTodayPlan(model.ProgressTodayState{CompletedCards: 9, RemainingCards: 1}, 10, []model.ProgressWorkloadDay{{Count: 1, PlannedNew: 0}})
	if partial.CompletedCards != 9 || partial.RemainingCards != 1 || partial.Completed != 9 || partial.Total != 10 {
		t.Fatalf("partial=%+v", partial)
	}
	complete := buildTodayPlan(model.ProgressTodayState{CompletedCards: 10}, 10, []model.ProgressWorkloadDay{{Count: 0, PlannedNew: 0}})
	if complete.Completed != 10 || complete.Total != 10 || complete.RemainingCards != 0 || complete.PlannedNew != 0 {
		t.Fatalf("complete=%+v", complete)
	}
}

func TestPlanNewWorkloadSpreadsNewCardsAcrossSevenDayCapacity(t *testing.T) {
	days := fillWorkload(nil, time.Date(2026, 8, 9, 0, 0, 0, 0, time.UTC))
	got := planNewWorkload(days, 8, 3, 0)
	want := []int{3, 3, 2, 0, 0, 0, 0}
	for i := range want {
		if got[i].PlannedNew != want[i] {
			t.Fatalf("day %d planned_new=%d want=%d workload=%+v", i, got[i].PlannedNew, want[i], got)
		}
	}
}

func TestPlanNewWorkloadUsesRemainingTodayThenFullFutureQuota(t *testing.T) {
	days := fillWorkload(nil, time.Date(2026, 8, 9, 0, 0, 0, 0, time.UTC))
	got := planNewWorkload(days, 8, 3, 2)
	want := []int{1, 3, 3, 1, 0, 0, 0}
	for i := range want {
		if got[i].PlannedNew != want[i] {
			t.Fatalf("day %d planned_new=%d want=%d workload=%+v", i, got[i].PlannedNew, want[i], got)
		}
	}
}

func TestProgressStreakStaysAliveFromYesterday(t *testing.T) {
	if got := consecutiveStreak([]string{"2026-08-08", "2026-08-07"}, "2026-08-09"); got != 2 {
		t.Fatalf("streak=%d", got)
	}
}
