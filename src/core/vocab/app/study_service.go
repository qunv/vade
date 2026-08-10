package app

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
	"vade.dev/core/vocab/repo"
)

var ErrInvalidLearningPreferences = errors.New("invalid learning preferences")

const (
	DefaultStudyQueueLimit = 20
	MaxStudyQueueLimit     = 100
)

type StudyService struct {
	study   repo.StudyRepository
	reviews repo.ReviewRepository
	vocab   repo.VocabularyRepository
}

func NewStudyService(study repo.StudyRepository, reviews repo.ReviewRepository, vocab repo.VocabularyRepository) *StudyService {
	return &StudyService{study: study, reviews: reviews, vocab: vocab}
}

func DefaultLearningPreferences() model.LearningPreferences {
	return model.LearningPreferences{NewCardsPerDay: 10, ReviewGoalPerDay: 30, PreferredSourceLanguage: "en", PreferredTargetLanguage: "vi", PreferredPronunciationLocale: "en-US", DesiredRetention: 0.90, ProductiveRecallEnabled: true, ClozePracticeEnabled: true, ListeningPracticeEnabled: true, AdaptiveCardsEnabled: true}
}

func (s *StudyService) Preferences(ctx context.Context, userID uuid.UUID) (model.LearningPreferences, error) {
	if userID == uuid.Nil {
		return model.LearningPreferences{}, ErrInvalidLearningPreferences
	}
	prefs, found, err := s.study.GetLearningPreferences(ctx, userID)
	if err != nil {
		return model.LearningPreferences{}, err
	}
	if !found {
		return DefaultLearningPreferences(), nil
	}
	return prefs, nil
}

func (s *StudyService) UpdatePreferences(ctx context.Context, userID uuid.UUID, patch model.LearningPreferencesPatch) (model.LearningPreferences, error) {
	current, err := s.Preferences(ctx, userID)
	if err != nil {
		return model.LearningPreferences{}, err
	}
	if patch.NewCardsPerDay != nil {
		current.NewCardsPerDay = *patch.NewCardsPerDay
	}
	if patch.ReviewGoalPerDay != nil {
		current.ReviewGoalPerDay = *patch.ReviewGoalPerDay
	}
	if patch.PreferredSourceLanguage != nil {
		current.PreferredSourceLanguage = *patch.PreferredSourceLanguage
	}
	if patch.PreferredTargetLanguage != nil {
		current.PreferredTargetLanguage = *patch.PreferredTargetLanguage
	}
	if patch.PreferredPronunciationLocale != nil {
		current.PreferredPronunciationLocale = strings.TrimSpace(*patch.PreferredPronunciationLocale)
	}
	if patch.AutoPlayPronunciation != nil {
		current.AutoPlayPronunciation = *patch.AutoPlayPronunciation
	}
	if patch.DesiredRetention != nil {
		current.DesiredRetention = *patch.DesiredRetention
	}
	if patch.ProductiveRecallEnabled != nil {
		current.ProductiveRecallEnabled = *patch.ProductiveRecallEnabled
	}
	if patch.ClozePracticeEnabled != nil {
		current.ClozePracticeEnabled = *patch.ClozePracticeEnabled
	}
	if patch.ListeningPracticeEnabled != nil {
		current.ListeningPracticeEnabled = *patch.ListeningPracticeEnabled
	}
	if patch.TypingPracticeEnabled != nil {
		current.TypingPracticeEnabled = *patch.TypingPracticeEnabled
	}
	if patch.AdaptiveCardsEnabled != nil {
		current.AdaptiveCardsEnabled = *patch.AdaptiveCardsEnabled
	}
	if err := validateLearningPreferences(current); err != nil {
		return model.LearningPreferences{}, err
	}
	return s.study.UpsertLearningPreferences(ctx, userID, current)
}

func (s *StudyService) Home(ctx context.Context, userID uuid.UUID, now time.Time) (model.HomeSnapshot, error) {
	if userID == uuid.Nil {
		return model.HomeSnapshot{}, ErrInvalidLearningPreferences
	}
	if now.IsZero() {
		now = time.Now().UTC()
	} else {
		now = now.UTC()
	}
	prefs, err := s.Preferences(ctx, userID)
	if err != nil {
		return model.HomeSnapshot{}, err
	}
	timezone, err := s.study.GetStudyTimezone(ctx, userID)
	if err != nil {
		return model.HomeSnapshot{}, err
	}
	dayStart := startOfLocalDay(now, timezone)
	counts, err := s.study.GetStudyCounts(ctx, userID, now, dayStart)
	if err != nil {
		return model.HomeSnapshot{}, err
	}
	remaining := prefs.NewCardsPerDay - counts.IntroducedToday
	if remaining < 0 {
		remaining = 0
	}
	if remaining > counts.NewCount {
		remaining = counts.NewCount
	}
	recent, err := s.vocab.ListUserVocabulary(ctx, userID, 5, nil)
	if err != nil {
		return model.HomeSnapshot{}, err
	}
	return model.HomeSnapshot{DueCount: counts.DueCount, NewCount: counts.NewCount, NewAvailable: remaining, IntroducedToday: counts.IntroducedToday, Preferences: prefs, Recent: recent.Items, Timezone: timezone}, nil
}

func (s *StudyService) Queue(ctx context.Context, userID uuid.UUID, now time.Time, limit int) (model.StudyQueue, error) {
	if userID == uuid.Nil {
		return model.StudyQueue{}, ErrInvalidLearningPreferences
	}
	if limit == 0 {
		limit = DefaultStudyQueueLimit
	}
	if limit < 1 || limit > MaxStudyQueueLimit {
		return model.StudyQueue{}, ErrInvalidLearningPreferences
	}
	if now.IsZero() {
		now = time.Now().UTC()
	} else {
		now = now.UTC()
	}
	home, err := s.Home(ctx, userID, now)
	if err != nil {
		return model.StudyQueue{}, err
	}
	dueLimit := limit
	due, err := s.reviews.GetDueCards(ctx, userID, now, dueLimit)
	if err != nil {
		return model.StudyQueue{}, err
	}
	remainingSlots := limit - len(due)
	newLimit := home.NewAvailable
	if newLimit > remainingSlots {
		newLimit = remainingSlots
	}
	var newCards []model.DueCard
	if newLimit > 0 {
		newCards, err = s.study.GetNewCards(ctx, userID, newLimit)
		if err != nil {
			return model.StudyQueue{}, err
		}
	}
	items := append(due, newCards...)
	return model.StudyQueue{Items: items, DueCount: home.DueCount, NewAvailable: home.NewAvailable, GeneratedAt: now}, nil
}

func validateLearningPreferences(p model.LearningPreferences) error {
	if p.NewCardsPerDay < 0 || p.NewCardsPerDay > 100 || p.ReviewGoalPerDay < 1 || p.ReviewGoalPerDay > 500 || !p.PreferredSourceLanguage.Valid() || !p.PreferredTargetLanguage.Valid() || strings.TrimSpace(p.PreferredPronunciationLocale) == "" || p.DesiredRetention <= 0.5 || p.DesiredRetention >= 1 {
		return ErrInvalidLearningPreferences
	}
	return nil
}

func startOfLocalDay(now time.Time, timezone string) time.Time {
	location, err := time.LoadLocation(timezone)
	if err != nil {
		location = time.UTC
	}
	local := now.In(location)
	return time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, location).UTC()
}
