package model

import "time"

type ProgressMetrics struct {
	DueNow              int
	ReviewsToday        int
	Reviews7Days        int
	NewToday            int
	New7Days            int
	ActiveWords         int
	MatureWords         int
	DifficultWords      int
	RememberedReviews30 int
	TotalReviews30      int
	AverageDurationMS7  int
}

type ProgressWorkloadDay struct {
	Date       string
	Count      int
	PlannedNew int
}

type ProgressTodayState struct {
	CompletedCards int
	RemainingCards int
}

type ProgressSnapshot struct {
	Metrics          ProgressMetrics
	TodayState       ProgressTodayState
	Activity         []string
	Workload         []ProgressWorkloadDay
	StudyCounts      StudyCounts
	Preferences      LearningPreferences
	PreferencesFound bool
}

type ProgressTodayPlan struct {
	CompletedCards   int
	RemainingCards   int
	CompletedReviews int
	IntroducedNew    int
	RemainingReviews int
	PlannedNew       int
	Completed        int
	Total            int
}

type ProgressOverview struct {
	DueNow              int
	ReviewsToday        int
	Reviews7Days        int
	NewToday            int
	New7Days            int
	NewWaiting          int
	NewAvailableToday   int
	NewDailyLimit       int
	ActiveWords         int
	MatureWords         int
	DifficultWords      int
	RememberedReviews30 int
	TotalReviews30      int
	RememberedRate30    float64
	AverageDurationMS7  int
	StreakDays          int
	Timezone            string
	TodayPlan           ProgressTodayPlan
	Workload            []ProgressWorkloadDay
	GeneratedAt         time.Time
}
