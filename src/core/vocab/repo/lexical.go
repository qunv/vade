package repo

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
)

var ErrVocabularyNotFound = errors.New("vocabulary not found")

type LexicalRepository interface {
	GetVocabularyDetail(ctx context.Context, userID, userVocabularyID uuid.UUID) (model.VocabularyDetail, error)
	FindCachedEnrichment(ctx context.Context, normalizedText string, sourceLanguage, translationLanguage model.LanguageCode, itemType model.VocabularyItemType) (model.EnrichmentResult, model.EnrichmentStatus, bool, error)
	CacheEnrichment(ctx context.Context, displayText, normalizedText string, sourceLanguage, translationLanguage model.LanguageCode, itemType model.VocabularyItemType, result model.EnrichmentResult, completedAt time.Time) error
	ClaimEnrichmentJob(ctx context.Context, now time.Time) (model.EnrichmentJob, bool, error)
	CompleteEnrichment(ctx context.Context, job model.EnrichmentJob, result model.EnrichmentResult, completedAt time.Time) error
	FailEnrichment(ctx context.Context, job model.EnrichmentJob, errorCode string, retryable bool, nextAttemptAt time.Time) error
	RequeueEnrichment(ctx context.Context, userID, userVocabularyID uuid.UUID) error
	SetMeaningSelection(ctx context.Context, userID, userVocabularyID uuid.UUID, selections []model.MeaningSelection) error
}
