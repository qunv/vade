package model

import "time"

type ReminderPreferences struct {
	Enabled                bool
	Timezone               string
	QuietHoursStart        *string
	QuietHoursEnd          *string
	MaxNotificationsPerDay int
	MinIntervalMinutes     int
}

type ReminderPreferencesPatch struct {
	Enabled                *bool
	Timezone               *string
	QuietHoursStart        *string
	QuietHoursEnd          *string
	MaxNotificationsPerDay *int
	MinIntervalMinutes     *int
}

type NextDue struct {
	DueAt                *time.Time
	NotifyAt             *time.Time
	NotificationsEnabled bool
	Timezone             string
}
