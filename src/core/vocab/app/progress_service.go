package app

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
	"vade.dev/core/vocab/repo"
)

var ErrInvalidProgressRequest = errors.New("invalid progress request")

type ProgressService struct {
	progress repo.ProgressRepository
	study    repo.StudyRepository
}

func NewProgressService(progress repo.ProgressRepository, study repo.StudyRepository) *ProgressService {
	return &ProgressService{progress: progress, study: study}
}

func (s *ProgressService) Overview(ctx context.Context, userID uuid.UUID, now time.Time) (model.ProgressOverview, error) {
	if userID == uuid.Nil {
		return model.ProgressOverview{}, ErrInvalidProgressRequest
	}
	if now.IsZero() {
		now = time.Now().UTC()
	} else {
		now = now.UTC()
	}
	timezone, err := s.study.GetStudyTimezone(ctx, userID)
	if err != nil {
		return model.ProgressOverview{}, err
	}
	location, err := time.LoadLocation(timezone)
	if err != nil {
		location = time.UTC
		timezone = "UTC"
	}
	localNow := now.In(location)
	todayStartLocal := time.Date(localNow.Year(), localNow.Month(), localNow.Day(), 0, 0, 0, 0, location)
	todayStart := todayStartLocal.UTC()
	sevenStart := todayStartLocal.AddDate(0, 0, -6).UTC()
	thirtyStart := todayStartLocal.AddDate(0, 0, -29).UTC()
	metrics, err := s.progress.GetProgressMetrics(ctx, userID, now, todayStart, sevenStart, thirtyStart)
	if err != nil {
		return model.ProgressOverview{}, err
	}
	prefs, found, err := s.study.GetLearningPreferences(ctx, userID)
	if err != nil {
		return model.ProgressOverview{}, err
	}
	if !found {
		prefs = DefaultLearningPreferences()
	}
	studyCounts, err := s.study.GetStudyCounts(ctx, userID, now, todayStart)
	if err != nil {
		return model.ProgressOverview{}, err
	}
	newAvailableToday := prefs.NewCardsPerDay - studyCounts.IntroducedToday
	if newAvailableToday < 0 {
		newAvailableToday = 0
	}
	if newAvailableToday > studyCounts.NewCount {
		newAvailableToday = studyCounts.NewCount
	}
	activity, err := s.progress.GetReviewActivityDates(ctx, userID, todayStartLocal.AddDate(0, 0, -365).UTC(), timezone)
	if err != nil {
		return model.ProgressOverview{}, err
	}
	todayEnd := todayStartLocal.AddDate(0, 0, 1).UTC()
	todayState, err := s.progress.GetTodayProgressState(ctx, userID, todayStart, todayEnd)
	if err != nil {
		return model.ProgressOverview{}, err
	}
	workloadEnd := todayStartLocal.AddDate(0, 0, 7).UTC()
	workload, err := s.progress.GetProgressWorkload(ctx, userID, todayStart, workloadEnd, timezone)
	if err != nil {
		return model.ProgressOverview{}, err
	}
	workload = fillWorkload(workload, todayStartLocal)
	if len(workload) > 0 {
		// Today is an execution bucket: carry overdue active cards forward instead of
		// hiding them because their original due date fell before the local day start.
		workload[0].Count = todayState.RemainingCards
	}
	workload = planNewWorkload(workload, studyCounts.NewCount, prefs.NewCardsPerDay, studyCounts.IntroducedToday)
	todayPlan := buildTodayPlan(todayState, studyCounts.IntroducedToday, workload)
	rate := 0.0
	if metrics.TotalReviews30 > 0 {
		rate = float64(metrics.RememberedReviews30) / float64(metrics.TotalReviews30)
	}
	return model.ProgressOverview{
		DueNow: metrics.DueNow, ReviewsToday: metrics.ReviewsToday, Reviews7Days: metrics.Reviews7Days,
		NewToday: metrics.NewToday, New7Days: metrics.New7Days, NewWaiting: studyCounts.NewCount,
		NewAvailableToday: newAvailableToday, NewDailyLimit: prefs.NewCardsPerDay, ActiveWords: metrics.ActiveWords,
		MatureWords: metrics.MatureWords, DifficultWords: metrics.DifficultWords,
		RememberedReviews30: metrics.RememberedReviews30, TotalReviews30: metrics.TotalReviews30,
		RememberedRate30: rate, AverageDurationMS7: metrics.AverageDurationMS7,
		StreakDays: consecutiveStreak(activity, localNow.Format("2006-01-02")), Timezone: timezone,
		TodayPlan: todayPlan, Workload: workload, GeneratedAt: now,
	}, nil
}

func buildTodayPlan(state model.ProgressTodayState, introducedToday int, workload []model.ProgressWorkloadDay) model.ProgressTodayPlan {
	completedCards := state.CompletedCards
	if completedCards < 0 {
		completedCards = 0
	}
	remainingCards := state.RemainingCards
	if remainingCards < 0 {
		remainingCards = 0
	}
	if introducedToday < 0 {
		introducedToday = 0
	}
	plannedNew := 0
	if len(workload) > 0 {
		plannedNew = workload[0].PlannedNew
	}
	if plannedNew < 0 {
		plannedNew = 0
	}
	return model.ProgressTodayPlan{
		CompletedCards:   completedCards,
		RemainingCards:   remainingCards,
		CompletedReviews: completedCards,
		IntroducedNew:    introducedToday,
		RemainingReviews: remainingCards,
		PlannedNew:       plannedNew,
		Completed:        completedCards,
		Total:            completedCards + remainingCards + plannedNew,
	}
}

func consecutiveStreak(activity []string, today string) int {
	set := make(map[string]struct{}, len(activity))
	for _, day := range activity {
		set[day] = struct{}{}
	}
	base, err := time.Parse("2006-01-02", today)
	if err != nil {
		return 0
	}
	// A streak can remain alive when the user has not studied yet today but did yesterday.
	if _, ok := set[today]; !ok {
		base = base.AddDate(0, 0, -1)
	}
	streak := 0
	for {
		key := base.Format("2006-01-02")
		if _, ok := set[key]; !ok {
			break
		}
		streak++
		base = base.AddDate(0, 0, -1)
	}
	return streak
}

func planNewWorkload(days []model.ProgressWorkloadDay, newCount, dailyLimit, introducedToday int) []model.ProgressWorkloadDay {
	remaining := newCount
	if remaining < 0 {
		remaining = 0
	}
	if dailyLimit < 0 {
		dailyLimit = 0
	}
	for i := range days {
		capacity := dailyLimit
		if i == 0 {
			capacity -= introducedToday
			if capacity < 0 {
				capacity = 0
			}
		}
		if capacity > remaining {
			capacity = remaining
		}
		days[i].PlannedNew = capacity
		remaining -= capacity
		if remaining == 0 {
			break
		}
	}
	return days
}

func fillWorkload(rows []model.ProgressWorkloadDay, start time.Time) []model.ProgressWorkloadDay {
	counts := map[string]int{}
	for _, row := range rows {
		counts[row.Date] = row.Count
	}
	out := make([]model.ProgressWorkloadDay, 0, 7)
	for i := 0; i < 7; i++ {
		date := start.AddDate(0, 0, i).Format("2006-01-02")
		out = append(out, model.ProgressWorkloadDay{Date: date, Count: counts[date]})
	}
	return out
}
