package httpapi

import (
	"encoding/json"
	"errors"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	vocabapp "vade.dev/core/vocab/app"
	"vade.dev/core/vocab/model"
)

type sensePreviewRequest struct {
	Text                string  `json:"text" binding:"required"`
	SourceLanguage      string  `json:"source_language" binding:"required"`
	TranslationLanguage string  `json:"translation_language" binding:"required"`
	ItemType            string  `json:"item_type"`
	ContextSentence     *string `json:"context_sentence"`
}

type meaningSelectionRequest struct {
	Meanings []struct {
		ID        string `json:"id" binding:"required"`
		Selected  bool   `json:"selected"`
		IsPrimary bool   `json:"is_primary"`
	} `json:"meanings" binding:"required"`
}

func (s *apiServer) previewVocabularySenses(c *gin.Context) {
	var req sensePreviewRequest
	if c.ShouldBindJSON(&req) != nil {
		writeError(c, 400, errInvalidLexical)
		return
	}
	result, recommended, err := s.lexical.PreviewSenses(c, req.Text, model.LanguageCode(req.SourceLanguage), model.LanguageCode(req.TranslationLanguage), model.VocabularyItemType(req.ItemType), req.ContextSentence)
	if err != nil {
		if errors.Is(err, vocabapp.ErrInvalidLexicalRequest) {
			writeError(c, 400, errInvalidLexical)
		} else {
			writeError(c, 503, "VOCAB_SENSE_PREVIEW_UNAVAILABLE")
		}
		return
	}
	meanings := make([]gin.H, 0, len(result.Meanings))
	for _, meaning := range result.Meanings {
		var evidence struct {
			Definition string `json:"definition_en"`
		}
		_ = json.Unmarshal(meaning.Metadata, &evidence)
		meanings = append(meanings, gin.H{
			"position": meaning.Position, "part_of_speech": meaning.PartOfSpeech,
			"meaning_text": meaning.MeaningText, "definition_text": meaning.DefinitionText,
			"definition_en": evidence.Definition, "example_sentence": meaning.ExampleSentence,
			"example_translation": meaning.ExampleTranslation, "synonyms": meaning.Synonyms, "source_name": meaning.SourceName, "recommended": meaning.Position == recommended,
		})
	}
	writeOK(c, gin.H{"meanings": meanings, "provider": result.Provider, "partial": result.Partial})
}

func (s *apiServer) getVocabularyDetail(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		writeError(c, 400, errInvalidLexical)
		return
	}
	detail, err := s.lexical.Detail(c, currentUser(c), id)
	if err != nil {
		if !writeDomainError(c, err) {
			writeError(c, 500, "Internal error")
		}
		return
	}
	writeOK(c, vocabularyDetailResponse(detail))
}

func (s *apiServer) retryVocabularyEnrichment(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		writeError(c, 400, errInvalidLexical)
		return
	}
	if err := s.lexical.Retry(c, currentUser(c), id); err != nil {
		if !writeDomainError(c, err) {
			writeError(c, 500, "Internal error")
		}
		return
	}
	writeOK(c, gin.H{"status": model.EnrichmentPending})
}

func (s *apiServer) selectVocabularyMeanings(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		writeError(c, 400, errInvalidLexical)
		return
	}
	var req meaningSelectionRequest
	if c.ShouldBindJSON(&req) != nil {
		writeError(c, 400, errInvalidLexical)
		return
	}
	selections := make([]model.MeaningSelection, 0, len(req.Meanings))
	for _, item := range req.Meanings {
		meaningID, parseErr := uuid.Parse(item.ID)
		if parseErr != nil {
			writeError(c, 400, errInvalidLexical)
			return
		}
		selections = append(selections, model.MeaningSelection{MeaningID: meaningID, Selected: item.Selected, IsPrimary: item.IsPrimary})
	}
	if err := s.lexical.SelectMeanings(c, currentUser(c), id, selections); err != nil {
		if !writeDomainError(c, err) {
			writeError(c, 500, "Internal error")
		}
		return
	}
	detail, err := s.lexical.Detail(c, currentUser(c), id)
	if err != nil {
		if !writeDomainError(c, err) {
			writeError(c, 500, "Internal error")
		}
		return
	}
	writeOK(c, vocabularyDetailResponse(detail))
}

func vocabularyDetailResponse(detail model.VocabularyDetail) gin.H {
	pronunciations := make([]gin.H, 0, len(detail.Pronunciations))
	for _, p := range detail.Pronunciations {
		pronunciations = append(pronunciations, gin.H{"id": p.ID.String(), "locale": p.Locale, "system": p.System, "phonetic": p.Phonetic, "audio_url": p.AudioURL, "source_name": p.SourceName, "is_primary": p.IsPrimary})
	}
	meanings := make([]gin.H, 0, len(detail.Meanings))
	for _, m := range detail.Meanings {
		meanings = append(meanings, gin.H{"id": m.ID.String(), "meaning_language": m.MeaningLanguage, "part_of_speech": m.PartOfSpeech, "meaning_text": m.MeaningText, "definition_text": m.DefinitionText, "example_sentence": m.ExampleSentence, "example_translation": m.ExampleTranslation, "source_name": m.SourceName, "position": m.Position, "is_verified": m.IsVerified, "selected": m.Selected, "is_primary": m.IsPrimary, "selection_source": m.SelectionSource, "context_score": m.ContextScore, "context_recommended": m.ContextRecommended, "synonyms": m.Synonyms})
	}
	contexts := make([]gin.H, 0, len(detail.Contexts))
	for _, x := range detail.Contexts {
		contexts = append(contexts, gin.H{"id": x.ID.String(), "source_type": x.SourceType, "page_url": x.PageURL, "page_title": x.PageTitle, "captured_text": x.CapturedText, "context_sentence": x.ContextSentence, "captured_at": x.CapturedAt.UTC().Format(time.RFC3339Nano)})
	}
	item := gin.H{"id": detail.VocabularyItemID.String(), "display_text": detail.DisplayText, "normalized_text": detail.NormalizedText, "lemma": detail.Lemma, "item_type": detail.ItemType, "language": detail.SourceLanguage, "pronunciations": pronunciations}
	learningCards := make([]gin.H, 0, len(detail.LearningCards))
	for _, card := range detail.LearningCards {
		history := make([]gin.H, 0, len(card.History))
		for _, event := range card.History {
			history = append(history, gin.H{
				"reviewed_at": event.ReviewedAt.UTC().Format(time.RFC3339Nano), "rating": event.Rating,
				"previous_state": event.PreviousState, "next_state": event.NextState, "previous_due_at": formatTimePtr(event.PreviousDueAt),
				"next_due_at": event.NextDueAt.UTC().Format(time.RFC3339Nano), "scheduled_days": event.ScheduledDays,
				"difficulty": event.Difficulty, "stability": event.Stability,
			})
		}
		learningCard := gin.H{
			"card_id": card.CardID.String(), "card_type": card.CardType, "state": card.State, "introduced_at": formatTimePtr(card.IntroducedAt),
			"due_at": card.DueAt.UTC().Format(time.RFC3339Nano), "schedule_version": card.ScheduleVersion, "last_review_at": formatTimePtr(card.LastReviewAt),
			"difficulty": card.Difficulty, "stability": card.Stability, "repetitions": card.Repetitions, "lapses": card.Lapses,
			"scheduled_days": card.ScheduledDays, "history": history,
		}
		if card.VocabularyMeaningID != nil {
			learningCard["vocabulary_meaning_id"] = card.VocabularyMeaningID.String()
		}
		learningCards = append(learningCards, learningCard)
	}
	out := gin.H{"id": detail.ID.String(), "item": item, "translation_language": detail.TranslationLanguage, "meanings": meanings, "custom_meaning": detail.CustomMeaning, "personal_note": detail.PersonalNote, "save_count": detail.SaveCount, "status": detail.UserStatus, "favorite": detail.Favorite, "version": detail.Version, "tags": detail.Tags, "archived_at": formatTimePtr(detail.ArchivedAt), "first_saved_at": detail.FirstSavedAt.UTC().Format(time.RFC3339Nano), "last_saved_at": detail.LastSavedAt.UTC().Format(time.RFC3339Nano), "contexts": contexts, "enrichment": gin.H{"status": detail.Enrichment.Status, "version": detail.Enrichment.EnrichmentVersion, "provider": detail.Enrichment.Provider, "last_error_code": detail.Enrichment.LastErrorCode, "last_attempt_at": formatTimePtr(detail.Enrichment.LastAttemptAt), "completed_at": formatTimePtr(detail.Enrichment.CompletedAt)}}
	if detail.CardID != nil {
		out["learning"] = gin.H{"card_id": detail.CardID.String(), "state": detail.LearningState, "introduced_at": formatTimePtr(detail.IntroducedAt), "due_at": formatTimePtr(detail.DueAt), "schedule_version": detail.ScheduleVersion, "cards": learningCards}
	}
	return out
}

func formatTimePtr(value *time.Time) any {
	if value == nil {
		return nil
	}
	return value.UTC().Format(time.RFC3339Nano)
}
