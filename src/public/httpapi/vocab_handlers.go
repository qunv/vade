package httpapi

import (
	"encoding/json"
	"errors"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	vocabapp "vade.dev/core/vocab/app"
	"vade.dev/core/vocab/model"
	vocabrepo "vade.dev/core/vocab/repo"
	"vade.dev/core/vocab/srs"
)

const (
	errInvalidCapture        = "VOCAB_INVALID_CAPTURE"
	errCaptureReplayConflict = "VOCAB_CAPTURE_IDEMPOTENCY_CONFLICT"
	errUnsupportedLanguage   = "VOCAB_UNSUPPORTED_LANGUAGE"
	errInvalidClient         = "VOCAB_INVALID_CLIENT"
	errInvalidReview         = "VOCAB_INVALID_REVIEW"
	errReviewNotFound        = "VOCAB_REVIEW_NOT_FOUND"
	errReviewReplayConflict  = "VOCAB_REVIEW_IDEMPOTENCY_CONFLICT"
	errScheduleConflict      = "VOCAB_SCHEDULE_CONFLICT"
	errInvalidReminder       = "VOCAB_INVALID_REMINDER_PREFERENCES"
	errUnsupportedScheduler  = "VOCAB_UNSUPPORTED_SCHEDULER"
	errInvalidLexical        = "VOCAB_INVALID_LEXICAL_REQUEST"
	errVocabularyNotFound    = "VOCAB_NOT_FOUND"
	errInvalidLearning       = "VOCAB_INVALID_LEARNING_PREFERENCES"
	errInvalidLibrary        = "VOCAB_INVALID_LIBRARY_REQUEST"
	errLibraryConflict       = "VOCAB_LIBRARY_CONFLICT"
	errInvalidProgress       = "VOCAB_INVALID_PROGRESS_REQUEST"
	errInvalidTopic          = "VOCAB_INVALID_TOPIC_REQUEST"
	errTopicNotFound         = "VOCAB_TOPIC_NOT_FOUND"
)

type captureRequest struct {
	ClientCaptureID     string          `json:"client_capture_id" binding:"required"`
	InstallationID      string          `json:"installation_id"`
	SourceLanguage      string          `json:"source_language" binding:"required"`
	TranslationLanguage string          `json:"translation_language" binding:"required"`
	ItemType            string          `json:"item_type"`
	Text                string          `json:"text" binding:"required"`
	CustomMeaning       *string         `json:"custom_meaning"`
	PersonalNote        *string         `json:"personal_note"`
	SourceType          string          `json:"source_type"`
	PageURL             *string         `json:"page_url"`
	PageTitle           *string         `json:"page_title"`
	ContextSentence     *string         `json:"context_sentence"`
	ContextBefore       *string         `json:"context_before"`
	ContextAfter        *string         `json:"context_after"`
	AnchorData          json.RawMessage `json:"anchor_data"`
	Metadata            json.RawMessage `json:"metadata"`
	CapturedAt          time.Time       `json:"captured_at"`
}

type registerClientRequest struct {
	InstallationKey      string          `json:"installation_key" binding:"required"`
	ClientType           string          `json:"client_type" binding:"required"`
	Timezone             string          `json:"timezone"`
	NotificationsEnabled *bool           `json:"notifications_enabled"`
	Metadata             json.RawMessage `json:"metadata"`
}

type answerReviewRequest struct {
	ClientReviewID  string          `json:"client_review_id" binding:"required"`
	InstallationID  string          `json:"installation_id"`
	Rating          int             `json:"rating" binding:"required,min=1,max=4"`
	ReviewedAt      time.Time       `json:"reviewed_at"`
	ScheduleVersion int64           `json:"schedule_version" binding:"required,min=1"`
	DurationMS      *int            `json:"duration_ms"`
	ResponseData    json.RawMessage `json:"response_data"`
}

type reminderPatchRequest struct {
	Enabled                *bool   `json:"enabled"`
	Timezone               *string `json:"timezone"`
	QuietHoursStart        *string `json:"quiet_hours_start"`
	QuietHoursEnd          *string `json:"quiet_hours_end"`
	MaxNotificationsPerDay *int    `json:"max_notifications_per_day"`
	MinIntervalMinutes     *int    `json:"min_interval_minutes"`
}

func (s *apiServer) registerClient(c *gin.Context) {
	var req registerClientRequest
	if c.ShouldBindJSON(&req) != nil {
		writeError(c, 400, errInvalidClient)
		return
	}
	enabled := true
	if req.NotificationsEnabled != nil {
		enabled = *req.NotificationsEnabled
	}
	result, err := s.clients.Register(c, currentUser(c), model.ClientRegistration{InstallationKey: req.InstallationKey, ClientType: model.ClientType(req.ClientType), Timezone: req.Timezone, NotificationsEnabled: enabled, Metadata: jsonOrEmpty(req.Metadata)})
	if err != nil {
		if !writeDomainError(c, err) {
			writeError(c, 500, "Internal error")
		}
		return
	}
	writeOK(c, gin.H{"id": result.ID.String(), "client_type": result.ClientType, "installation_key": result.InstallationKey, "timezone": result.Timezone, "notifications_enabled": result.NotificationsEnabled, "last_seen_at": result.LastSeenAt.UTC().Format(time.RFC3339Nano)})
}

func (s *apiServer) captureVocabulary(c *gin.Context) {
	var req captureRequest
	if c.ShouldBindJSON(&req) != nil {
		writeError(c, 400, errInvalidCapture)
		return
	}
	captureID, err := uuid.Parse(req.ClientCaptureID)
	if err != nil {
		writeError(c, 400, errInvalidCapture)
		return
	}
	installationID, ok := optionalUUID(req.InstallationID)
	if !ok {
		writeError(c, 400, errInvalidCapture)
		return
	}
	result, err := s.vocab.Capture(c, currentUser(c), model.Capture{ClientCaptureID: captureID, InstallationID: installationID, SourceLanguage: model.LanguageCode(req.SourceLanguage), TranslationLanguage: model.LanguageCode(req.TranslationLanguage), ItemType: model.VocabularyItemType(req.ItemType), DisplayText: req.Text, CustomMeaning: req.CustomMeaning, PersonalNote: req.PersonalNote, SourceType: model.CaptureSourceType(req.SourceType), PageURL: req.PageURL, PageTitle: req.PageTitle, ContextSentence: req.ContextSentence, ContextBefore: req.ContextBefore, ContextAfter: req.ContextAfter, AnchorData: jsonOrEmpty(req.AnchorData), Metadata: jsonOrEmpty(req.Metadata), CapturedAt: parseTimeOrNow(req.CapturedAt)})
	if err != nil {
		if !writeDomainError(c, err) {
			writeError(c, 500, "Internal error")
		}
		return
	}
	writeOK(c, gin.H{"vocabulary_item_id": result.VocabularyItemID.String(), "user_vocabulary_id": result.UserVocabularyID.String(), "card_id": result.CardID.String(), "schedule_version": result.ScheduleVersion, "due_at": result.DueAt.UTC().Format(time.RFC3339Nano), "save_count": result.SaveCount, "captured_at": result.CapturedAt.UTC().Format(time.RFC3339Nano), "idempotent_replay": result.IdempotentReplay})
}

func (s *apiServer) listVocabulary(c *gin.Context) {
	limit, ok := queryLimit(c)
	if !ok {
		return
	}
	page, cursor, err := s.vocab.List(c, currentUser(c), limit, c.Query("cursor"))
	if err != nil {
		if !writeDomainError(c, err) {
			writeError(c, 500, "Internal error")
		}
		return
	}
	items := make([]gin.H, 0, len(page.Items))
	for _, item := range page.Items {
		items = append(items, vocabularyListItemResponse(item))
	}
	writeOK(c, gin.H{"items": items, "next_cursor": cursor})
}

func (s *apiServer) dueReviews(c *gin.Context) {
	limit, ok := queryLimit(c)
	if !ok {
		return
	}
	cards, err := s.reviews.Due(c, currentUser(c), time.Now().UTC(), limit)
	if err != nil {
		if !writeDomainError(c, err) {
			writeError(c, 500, "Internal error")
		}
		return
	}
	items := make([]gin.H, 0, len(cards))
	for _, card := range cards {
		items = append(items, reviewCardResponse(card))
	}
	writeOK(c, gin.H{"items": items})
}

func (s *apiServer) reviewPreviews(c *gin.Context) {
	cardID, err := uuid.Parse(c.Param("card_id"))
	if err != nil {
		writeError(c, 400, errInvalidReview)
		return
	}
	previews, err := s.reviews.Preview(c, currentUser(c), cardID, time.Now().UTC())
	if err != nil {
		if !writeDomainError(c, err) {
			writeError(c, 500, "Internal error")
		}
		return
	}
	items := make([]gin.H, 0, len(previews))
	for _, preview := range previews {
		items = append(items, gin.H{"rating": preview.Rating, "state": preview.State, "due_at": preview.DueAt.UTC().Format(time.RFC3339Nano), "scheduled_days": preview.ScheduledDays})
	}
	writeOK(c, gin.H{"items": items, "generated_at": time.Now().UTC().Format(time.RFC3339Nano)})
}

func (s *apiServer) answerReview(c *gin.Context) {
	cardID, err := uuid.Parse(c.Param("card_id"))
	if err != nil {
		writeError(c, 400, errInvalidReview)
		return
	}
	var req answerReviewRequest
	if c.ShouldBindJSON(&req) != nil {
		writeError(c, 400, errInvalidReview)
		return
	}
	reviewID, err := uuid.Parse(req.ClientReviewID)
	if err != nil {
		writeError(c, 400, errInvalidReview)
		return
	}
	installationID, ok := optionalUUID(req.InstallationID)
	if !ok || req.Rating < int(srs.RatingAgain) || req.Rating > int(srs.RatingEasy) {
		writeError(c, 400, errInvalidReview)
		return
	}
	rating := srs.Rating(req.Rating)
	result, err := s.reviews.Answer(c, currentUser(c), model.ReviewCommand{CardID: cardID, ClientReviewID: reviewID, InstallationID: installationID, Rating: rating, ReviewedAt: parseTimeOrNow(req.ReviewedAt), ScheduleVersion: req.ScheduleVersion, DurationMS: req.DurationMS, ResponseData: jsonOrEmpty(req.ResponseData)})
	if err != nil {
		if !writeDomainError(c, err) {
			writeError(c, 500, "Internal error")
		}
		return
	}
	writeOK(c, gin.H{"card_id": result.CardID.String(), "client_review_id": result.ClientReviewID.String(), "schedule_version": result.ScheduleVersion, "state": result.State, "due_at": result.DueAt.UTC().Format(time.RFC3339Nano), "difficulty": result.Difficulty, "stability": result.Stability, "repetitions": result.Repetitions, "lapses": result.Lapses, "scheduled_days": result.ScheduledDays, "idempotent_replay": result.IdempotentReplay})
}

func (s *apiServer) getReminderPreferences(c *gin.Context) {
	p, err := s.reminders.Get(c, currentUser(c))
	if err != nil {
		if !writeDomainError(c, err) {
			writeError(c, 500, "Internal error")
		}
		return
	}
	writeOK(c, reminderResponse(p))
}

func (s *apiServer) updateReminderPreferences(c *gin.Context) {
	var req reminderPatchRequest
	if c.ShouldBindJSON(&req) != nil {
		writeError(c, 400, errInvalidReminder)
		return
	}
	p, err := s.reminders.Update(c, currentUser(c), model.ReminderPreferencesPatch{Enabled: req.Enabled, Timezone: req.Timezone, QuietHoursStart: req.QuietHoursStart, QuietHoursEnd: req.QuietHoursEnd, MaxNotificationsPerDay: req.MaxNotificationsPerDay, MinIntervalMinutes: req.MinIntervalMinutes})
	if err != nil {
		if !writeDomainError(c, err) {
			writeError(c, 500, "Internal error")
		}
		return
	}
	writeOK(c, reminderResponse(p))
}

func (s *apiServer) nextDue(c *gin.Context) {
	next, err := s.reminders.NextDue(c, currentUser(c))
	if err != nil {
		if !writeDomainError(c, err) {
			writeError(c, 500, "Internal error")
		}
		return
	}
	out := gin.H{"notifications_enabled": next.NotificationsEnabled, "timezone": next.Timezone}
	if next.DueAt != nil {
		out["due_at"] = next.DueAt.UTC().Format(time.RFC3339Nano)
	}
	if next.NotifyAt != nil {
		out["notify_at"] = next.NotifyAt.UTC().Format(time.RFC3339Nano)
	}
	writeOK(c, out)
}

func vocabularyListItemResponse(item model.UserVocabulary) gin.H {
	row := gin.H{"id": item.ID.String(), "vocabulary_item_id": item.VocabularyItemID.String(), "display_text": item.DisplayText, "normalized_text": item.NormalizedText, "source_language": item.SourceLanguage, "translation_language": item.TranslationLanguage, "item_type": item.ItemType, "phonetic": item.Phonetic, "primary_meaning": item.PrimaryMeaning, "part_of_speech": item.PartOfSpeech, "enrichment_status": item.EnrichmentStatus, "learning_state": item.LearningState, "introduced_at": formatTimePtr(item.IntroducedAt), "custom_meaning": item.CustomMeaning, "personal_note": item.PersonalNote, "save_count": item.SaveCount, "last_saved_at": item.LastSavedAt.UTC().Format(time.RFC3339Nano), "schedule_version": item.ScheduleVersion}
	if item.CardID != nil {
		row["card_id"] = item.CardID.String()
	}
	if item.DueAt != nil {
		row["due_at"] = item.DueAt.UTC().Format(time.RFC3339Nano)
	}
	return row
}

func reviewCardResponse(card model.DueCard) gin.H {
	row := gin.H{"card_id": card.CardID.String(), "user_vocabulary_id": card.UserVocabularyID.String(), "display_text": card.DisplayText, "phonetic": card.Phonetic, "part_of_speech": card.PartOfSpeech, "primary_meaning": card.PrimaryMeaning, "example_sentence": card.ExampleSentence, "example_translation": card.ExampleTranslation, "custom_meaning": card.CustomMeaning, "context_sentence": card.ContextSentence, "source_language": card.SourceLanguage, "translation_language": card.TranslationLanguage, "card_type": card.CardType, "due_at": card.DueAt.UTC().Format(time.RFC3339Nano), "schedule_version": card.ScheduleVersion, "is_new": card.IsNew, "introduced_at": formatTimePtr(card.IntroducedAt)}
	if card.VocabularyMeaningID != nil {
		row["vocabulary_meaning_id"] = card.VocabularyMeaningID.String()
	}
	return row
}

func reminderResponse(p model.ReminderPreferences) gin.H {
	return gin.H{"enabled": p.Enabled, "timezone": p.Timezone, "quiet_hours_start": p.QuietHoursStart, "quiet_hours_end": p.QuietHoursEnd, "max_notifications_per_day": p.MaxNotificationsPerDay, "min_interval_minutes": p.MinIntervalMinutes}
}
func optionalUUID(raw string) (*uuid.UUID, bool) {
	if raw == "" {
		return nil, true
	}
	parsed, err := uuid.Parse(raw)
	if err != nil {
		return nil, false
	}
	return &parsed, true
}
func jsonOrEmpty(value []byte) []byte {
	if len(value) == 0 {
		return []byte("{}")
	}
	return value
}

func writeDomainError(c *gin.Context, err error) bool {
	status, code := 0, ""
	switch {
	case errors.Is(err, vocabapp.ErrInvalidCapture), errors.Is(err, vocabrepo.ErrInvalidReference):
		status, code = 400, errInvalidCapture
	case errors.Is(err, vocabrepo.ErrCaptureIdempotencyConflict):
		status, code = 409, errCaptureReplayConflict
	case errors.Is(err, vocabapp.ErrInvalidLexicalRequest):
		status, code = 400, errInvalidLexical
	case errors.Is(err, vocabrepo.ErrVocabularyNotFound):
		status, code = 404, errVocabularyNotFound
	case errors.Is(err, vocabrepo.ErrUnsupportedLanguage):
		status, code = 400, errUnsupportedLanguage
	case errors.Is(err, vocabapp.ErrInvalidClientRegistration):
		status, code = 400, errInvalidClient
	case errors.Is(err, vocabapp.ErrInvalidReview), errors.Is(err, srs.ErrInvalidRating), errors.Is(err, srs.ErrInvalidProfile), errors.Is(err, srs.ErrInvalidState):
		status, code = 400, errInvalidReview
	case errors.Is(err, vocabrepo.ErrReviewNotFound):
		status, code = 404, errReviewNotFound
	case errors.Is(err, vocabapp.ErrReviewIdempotencyConflict):
		status, code = 409, errReviewReplayConflict
	case errors.Is(err, vocabrepo.ErrScheduleConflict):
		status, code = 409, errScheduleConflict
	case errors.Is(err, vocabapp.ErrInvalidProgressRequest):
		status, code = 400, errInvalidProgress
	case errors.Is(err, vocabapp.ErrInvalidLibraryRequest):
		status, code = 400, errInvalidLibrary
	case errors.Is(err, vocabapp.ErrInvalidTopicRequest):
		status, code = 400, errInvalidTopic
	case errors.Is(err, vocabapp.ErrTopicNotFound):
		status, code = 404, errTopicNotFound
	case errors.Is(err, vocabrepo.ErrLibraryConflict):
		status, code = 409, errLibraryConflict
	case errors.Is(err, vocabapp.ErrInvalidLearningPreferences):
		status, code = 400, errInvalidLearning
	case errors.Is(err, vocabapp.ErrInvalidReminderPreferences):
		status, code = 400, errInvalidReminder
	case errors.Is(err, srs.ErrUnsupportedAlgorithm):
		status, code = 422, errUnsupportedScheduler
	default:
		return false
	}
	writeError(c, status, code)
	return true
}
