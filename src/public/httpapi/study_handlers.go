package httpapi

import (
	"time"

	"github.com/gin-gonic/gin"
	"vade.dev/core/vocab/model"
)

type learningPreferencesPatchRequest struct {
	NewCardsPerDay               *int     `json:"new_cards_per_day"`
	ReviewGoalPerDay             *int     `json:"review_goal_per_day"`
	PreferredSourceLanguage      *string  `json:"preferred_source_language"`
	PreferredTargetLanguage      *string  `json:"preferred_target_language"`
	PreferredPronunciationLocale *string  `json:"preferred_pronunciation_locale"`
	AutoPlayPronunciation        *bool    `json:"auto_play_pronunciation"`
	DesiredRetention             *float64 `json:"desired_retention"`
	ProductiveRecallEnabled      *bool    `json:"productive_recall_enabled"`
	ClozePracticeEnabled         *bool    `json:"cloze_practice_enabled"`
	ListeningPracticeEnabled     *bool    `json:"listening_practice_enabled"`
	TypingPracticeEnabled        *bool    `json:"typing_practice_enabled"`
	AdaptiveCardsEnabled         *bool    `json:"adaptive_cards_enabled"`
}

func (s *apiServer) home(c *gin.Context) {
	snapshot, err := s.study.Home(c, currentUser(c), time.Now().UTC())
	if err != nil {
		if !writeDomainError(c, err) {
			writeError(c, 500, "Internal error")
		}
		return
	}
	recent := make([]gin.H, 0, len(snapshot.Recent))
	for _, item := range snapshot.Recent {
		recent = append(recent, vocabularyListItemResponse(item))
	}
	writeOK(c, gin.H{
		"due_count": snapshot.DueCount, "new_count": snapshot.NewCount,
		"new_available": snapshot.NewAvailable, "introduced_today": snapshot.IntroducedToday,
		"timezone": snapshot.Timezone, "preferences": learningPreferencesResponse(snapshot.Preferences), "recent": recent,
	})
}

func (s *apiServer) studyQueue(c *gin.Context) {
	limit, ok := queryLimit(c)
	if !ok {
		return
	}
	queue, err := s.study.Queue(c, currentUser(c), time.Now().UTC(), limit)
	if err != nil {
		if !writeDomainError(c, err) {
			writeError(c, 500, "Internal error")
		}
		return
	}
	items := make([]gin.H, 0, len(queue.Items))
	for _, card := range queue.Items {
		items = append(items, reviewCardResponse(card))
	}
	writeOK(c, gin.H{"items": items, "due_count": queue.DueCount, "new_available": queue.NewAvailable, "generated_at": queue.GeneratedAt.UTC().Format(time.RFC3339Nano)})
}

func (s *apiServer) getLearningPreferences(c *gin.Context) {
	prefs, err := s.study.Preferences(c, currentUser(c))
	if err != nil {
		if !writeDomainError(c, err) {
			writeError(c, 500, "Internal error")
		}
		return
	}
	writeOK(c, learningPreferencesResponse(prefs))
}

func (s *apiServer) updateLearningPreferences(c *gin.Context) {
	var req learningPreferencesPatchRequest
	if c.ShouldBindJSON(&req) != nil {
		writeError(c, 400, errInvalidLearning)
		return
	}
	var source, target *model.LanguageCode
	if req.PreferredSourceLanguage != nil {
		v := model.LanguageCode(*req.PreferredSourceLanguage)
		source = &v
	}
	if req.PreferredTargetLanguage != nil {
		v := model.LanguageCode(*req.PreferredTargetLanguage)
		target = &v
	}
	prefs, err := s.study.UpdatePreferences(c, currentUser(c), model.LearningPreferencesPatch{
		NewCardsPerDay: req.NewCardsPerDay, ReviewGoalPerDay: req.ReviewGoalPerDay,
		PreferredSourceLanguage: source, PreferredTargetLanguage: target,
		PreferredPronunciationLocale: req.PreferredPronunciationLocale,
		AutoPlayPronunciation:        req.AutoPlayPronunciation, DesiredRetention: req.DesiredRetention,
		ProductiveRecallEnabled: req.ProductiveRecallEnabled, ClozePracticeEnabled: req.ClozePracticeEnabled,
		ListeningPracticeEnabled: req.ListeningPracticeEnabled, TypingPracticeEnabled: req.TypingPracticeEnabled,
		AdaptiveCardsEnabled: req.AdaptiveCardsEnabled,
	})
	if err != nil {
		if !writeDomainError(c, err) {
			writeError(c, 500, "Internal error")
		}
		return
	}
	writeOK(c, learningPreferencesResponse(prefs))
}

func learningPreferencesResponse(p model.LearningPreferences) gin.H {
	return gin.H{"new_cards_per_day": p.NewCardsPerDay, "review_goal_per_day": p.ReviewGoalPerDay,
		"preferred_source_language": p.PreferredSourceLanguage, "preferred_target_language": p.PreferredTargetLanguage,
		"preferred_pronunciation_locale": p.PreferredPronunciationLocale, "auto_play_pronunciation": p.AutoPlayPronunciation,
		"desired_retention":         p.DesiredRetention,
		"productive_recall_enabled": p.ProductiveRecallEnabled, "cloze_practice_enabled": p.ClozePracticeEnabled,
		"listening_practice_enabled": p.ListeningPracticeEnabled, "typing_practice_enabled": p.TypingPracticeEnabled,
		"adaptive_cards_enabled": p.AdaptiveCardsEnabled}
}
