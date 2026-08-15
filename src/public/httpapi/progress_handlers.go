package httpapi

import (
	"math"
	"time"

	"github.com/gin-gonic/gin"
)

func (s *apiServer) progressOverview(c *gin.Context) {
	overview, err := s.progress.Overview(c, currentUser(c), time.Now().UTC())
	if err != nil {
		if !writeDomainError(c, err) {
			writeError(c, 500, "Internal error")
		}
		return
	}
	workload := make([]gin.H, 0, len(overview.Workload))
	for _, day := range overview.Workload {
		workload = append(workload, gin.H{"date": day.Date, "count": day.Count, "planned_new": day.PlannedNew})
	}
	todayPlan := gin.H{
		"completed_cards":   overview.TodayPlan.CompletedCards,
		"remaining_cards":   overview.TodayPlan.RemainingCards,
		"completed_reviews": overview.TodayPlan.CompletedReviews,
		"introduced_new":    overview.TodayPlan.IntroducedNew,
		"remaining_reviews": overview.TodayPlan.RemainingReviews,
		"planned_new":       overview.TodayPlan.PlannedNew,
		"completed":         overview.TodayPlan.Completed,
		"total":             overview.TodayPlan.Total,
	}
	writeOK(c, gin.H{
		"due_now": overview.DueNow, "reviews_today": overview.ReviewsToday, "reviews_7d": overview.Reviews7Days,
		"new_today": overview.NewToday, "new_7d": overview.New7Days,
		"new_waiting": overview.NewWaiting, "new_available_today": overview.NewAvailableToday, "new_daily_limit": overview.NewDailyLimit,
		"active_words": overview.ActiveWords,
		"mature_words": overview.MatureWords, "difficult_words": overview.DifficultWords,
		"remembered_reviews_30d": overview.RememberedReviews30, "total_reviews_30d": overview.TotalReviews30,
		"remembered_rate_30d":    math.Round(overview.RememberedRate30*1000) / 1000,
		"average_duration_ms_7d": overview.AverageDurationMS7, "streak_days": overview.StreakDays,
		"timezone": overview.Timezone, "today_plan": todayPlan, "workload": workload, "generated_at": overview.GeneratedAt.UTC().Format(time.RFC3339Nano),
	})
}
