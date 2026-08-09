package app

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/enrich"
	"vade.dev/core/vocab/model"
	"vade.dev/core/vocab/repo"
)

var ErrInvalidLexicalRequest = errors.New("invalid lexical request")

const maxEnrichmentAttempts = 5

type LexicalService struct {
	repository repo.LexicalRepository
	provider   enrich.Provider
}

func NewLexicalService(repository repo.LexicalRepository, provider enrich.Provider) *LexicalService {
	return &LexicalService{repository: repository, provider: provider}
}

func (s *LexicalService) Detail(ctx context.Context, userID, userVocabularyID uuid.UUID) (model.VocabularyDetail, error) {
	if userID == uuid.Nil || userVocabularyID == uuid.Nil {
		return model.VocabularyDetail{}, ErrInvalidLexicalRequest
	}
	return s.repository.GetVocabularyDetail(ctx, userID, userVocabularyID)
}

func (s *LexicalService) Retry(ctx context.Context, userID, userVocabularyID uuid.UUID) error {
	if userID == uuid.Nil || userVocabularyID == uuid.Nil {
		return ErrInvalidLexicalRequest
	}
	return s.repository.RequeueEnrichment(ctx, userID, userVocabularyID)
}

func (s *LexicalService) SelectMeanings(ctx context.Context, userID, userVocabularyID uuid.UUID, selections []model.MeaningSelection) error {
	if userID == uuid.Nil || userVocabularyID == uuid.Nil || len(selections) == 0 || len(selections) > 20 {
		return ErrInvalidLexicalRequest
	}
	primary := 0
	seen := make(map[uuid.UUID]struct{}, len(selections))
	for _, selection := range selections {
		if selection.MeaningID == uuid.Nil {
			return ErrInvalidLexicalRequest
		}
		if _, exists := seen[selection.MeaningID]; exists {
			return ErrInvalidLexicalRequest
		}
		seen[selection.MeaningID] = struct{}{}
		if selection.IsPrimary {
			if !selection.Selected {
				return ErrInvalidLexicalRequest
			}
			primary++
		}
	}
	if primary > 1 {
		return ErrInvalidLexicalRequest
	}
	return s.repository.SetMeaningSelection(ctx, userID, userVocabularyID, selections)
}

func (s *LexicalService) ProcessNext(ctx context.Context, now time.Time) (bool, error) {
	if s.provider == nil {
		return false, nil
	}
	if now.IsZero() {
		now = time.Now().UTC()
	}
	job, found, err := s.repository.ClaimEnrichmentJob(ctx, now.UTC())
	if err != nil || !found {
		return found, err
	}
	result, err := s.provider.Enrich(ctx, enrich.Request{
		DisplayText: job.DisplayText, NormalizedText: job.NormalizedText,
		SourceLanguage: job.SourceLanguage, TranslationLanguage: job.TranslationLanguage,
		ItemType: job.ItemType, ContextSentence: job.ContextSentence,
	})
	if err != nil {
		if ctx.Err() != nil {
			// Leave the claimed job RUNNING. The repository lease will reclaim it
			// after a process shutdown/crash instead of consuming a retry attempt.
			return true, ctx.Err()
		}
		retryable := job.Attempts < maxEnrichmentAttempts && !errors.Is(err, enrich.ErrUnsupportedPair) && !errors.Is(err, enrich.ErrRejected)
		delay := backoff(job.Attempts)
		if retryAfter, ok := enrich.RetryAfter(err); ok && retryAfter > delay {
			delay = retryAfter
		}
		if delay > 24*time.Hour {
			delay = 24 * time.Hour
		}
		next := now.Add(delay)
		code := sanitizeEnrichmentError(err)
		if failErr := s.repository.FailEnrichment(ctx, job, code, retryable, next); failErr != nil {
			return true, failErr
		}
		return true, nil
	}
	if err := validateEnrichmentResult(result); err != nil {
		retryable := job.Attempts < maxEnrichmentAttempts
		if failErr := s.repository.FailEnrichment(ctx, job, "INVALID_PROVIDER_RESULT", retryable, now.Add(backoff(job.Attempts))); failErr != nil {
			return true, failErr
		}
		return true, nil
	}
	return true, s.repository.CompleteEnrichment(ctx, job, result, now.UTC())
}

func backoff(attempt int) time.Duration {
	if attempt < 1 {
		attempt = 1
	}
	if attempt > 5 {
		attempt = 5
	}
	return time.Duration(1<<(attempt-1)) * time.Minute
}

func sanitizeEnrichmentError(err error) string {
	if errors.Is(err, enrich.ErrUnsupportedPair) {
		return "UNSUPPORTED_LANGUAGE_PAIR"
	}
	if errors.Is(err, enrich.ErrRejected) {
		return "PROVIDER_REJECTED"
	}
	if errors.Is(err, enrich.ErrUnavailable) {
		return "PROVIDER_UNAVAILABLE"
	}
	value := strings.ToUpper(strings.TrimSpace(err.Error()))
	if value == "" {
		return "PROVIDER_ERROR"
	}
	if len(value) > 120 {
		value = value[:120]
	}
	return value
}

func validateEnrichmentResult(result model.EnrichmentResult) error {
	if strings.TrimSpace(result.Provider) == "" {
		return fmt.Errorf("provider is required")
	}
	if len(result.Meanings) == 0 {
		return fmt.Errorf("at least one meaning is required")
	}
	for _, meaning := range result.Meanings {
		if strings.TrimSpace(meaning.MeaningText) == "" || meaning.Position < 1 || len(meaning.MeaningText) > MaxPersonalTextBytes {
			return fmt.Errorf("invalid meaning")
		}
		if len(meaning.Metadata) > MaxCaptureJSONBytes || (len(meaning.Metadata) > 0 && !json.Valid(meaning.Metadata)) {
			return fmt.Errorf("invalid meaning metadata")
		}
	}
	for _, pronunciation := range result.Pronunciations {
		if strings.TrimSpace(pronunciation.Locale) == "" || strings.TrimSpace(pronunciation.System) == "" || strings.TrimSpace(pronunciation.Phonetic) == "" {
			return fmt.Errorf("invalid pronunciation")
		}
	}
	return nil
}
