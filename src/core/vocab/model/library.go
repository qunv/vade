package model

import (
	"time"

	"github.com/google/uuid"
)

type LibraryQuery struct {
	ID            *uuid.UUID
	Query         string
	Status        string
	LearningState string
	FavoriteOnly  bool
	Tag           string
	Sort          string
	Limit         int
	Offset        int
	Cursor        string
	Now           time.Time
}

type LibraryItem struct {
	UserVocabulary
	Favorite      bool
	Version       int64
	Tags          []string
	Lapses        int
	ScheduledDays int
	SemanticState string
	ArchivedAt    *time.Time
}

type LibraryPage struct {
	Items      []LibraryItem
	Total      int
	NextCursor string
}

type LibraryUpdate struct {
	Version       int64
	CustomMeaning *string
	PersonalNote  *string
	Favorite      *bool
	Status        *string
	Tags          *[]string
}
