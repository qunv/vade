package app

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
)

type fakeProgressRepo struct {
	metrics  model.ProgressMetrics
	activity []string
	workload []model.ProgressWorkloadDay
}

func (f *fakeProgressRepo) GetProgressMetrics(context.Context, uuid.UUID, time.Time, time.Time, time.Time, time.Time) (model.ProgressMetrics, error) {
	return f.metrics, nil
}
func (f *fakeProgressRepo) GetReviewActivityDates(context.Context, uuid.UUID, time.Time, string) ([]string, error) {
	return f.activity, nil
}
func (f *fakeProgressRepo) GetProgressWorkload(context.Context, uuid.UUID, time.Time, time.Time, string) ([]model.ProgressWorkloadDay, error) {
	return f.workload, nil
}

type progressStudyRepo struct{ timezone string }

func (f *progressStudyRepo) GetLearningPreferences(context.Context, uuid.UUID) (model.LearningPreferences, bool, error) {
	return model.LearningPreferences{}, false, nil
}
func (f *progressStudyRepo) UpsertLearningPreferences(context.Context, uuid.UUID, model.LearningPreferences) (model.LearningPreferences, error) {
	panic("unused")
}
func (f *progressStudyRepo) GetStudyTimezone(context.Context, uuid.UUID) (string, error) {
	return f.timezone, nil
}
func (f *progressStudyRepo) GetStudyCounts(context.Context, uuid.UUID, time.Time, time.Time) (model.StudyCounts, error) {
	panic("unused")
}
func (f *progressStudyRepo) GetNewCards(context.Context, uuid.UUID, int) ([]model.DueCard, error) {
	panic("unused")
}

func TestProgressOverviewCalculatesRateStreakAndSevenDayWorkload(t *testing.T) {
	repo := &fakeProgressRepo{metrics: model.ProgressMetrics{DueNow: 2, ReviewsToday: 4, RememberedReviews30: 8, TotalReviews30: 10}, activity: []string{"2026-08-09", "2026-08-08", "2026-08-07"}, workload: []model.ProgressWorkloadDay{{Date: "2026-08-10", Count: 3}}}
	svc := NewProgressService(repo, &progressStudyRepo{timezone: "Asia/Bangkok"})
	now := time.Date(2026, 8, 9, 14, 0, 0, 0, time.UTC)
	overview, err := svc.Overview(context.Background(), uuid.New(), now)
	if err != nil {
		t.Fatal(err)
	}
	if overview.RememberedRate30 != 0.8 || overview.RememberedReviews30 != 8 || overview.TotalReviews30 != 10 || overview.StreakDays != 3 || len(overview.Workload) != 7 {
		t.Fatalf("overview=%+v", overview)
	}
	if overview.Workload[1].Date != "2026-08-10" || overview.Workload[1].Count != 3 {
		t.Fatalf("workload=%+v", overview.Workload)
	}
}

func TestProgressStreakStaysAliveFromYesterday(t *testing.T) {
	if got := consecutiveStreak([]string{"2026-08-08", "2026-08-07"}, "2026-08-09"); got != 2 {
		t.Fatalf("streak=%d", got)
	}
}
