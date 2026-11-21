package app

import (
	"context"
	"errors"
	"log/slog"
	"strings"
	"sync/atomic"
	"time"

	"vade.dev/core/vocab/enrich"
	"vade.dev/core/vocab/model"
	"vade.dev/core/vocab/repo"
)

// maxTranslationsPerJob covers every field of a fully enriched item
// (maxCanonicalSenses definitions and examples) in one pass.
const maxTranslationsPerJob = 8

// TranslationService runs TRANSLATION jobs: it fills the definition and
// example translations of a saved item's shared meanings, which enrichment no
// longer spends translation quota on. The result is written to the shared
// meaning row, so every later learner of the item gets it for free.
type TranslationService struct {
	repository repo.TranslationRepository
	translator enrich.Translator

	processed, done, partial, retried, failedFinal, translations, quotaDeferred atomic.Uint64
}

func (s *TranslationService) Stats() model.TranslationJobStats {
	return model.TranslationJobStats{
		Processed: s.processed.Load(), Done: s.done.Load(), Partial: s.partial.Load(), Retried: s.retried.Load(),
		FailedFinal: s.failedFinal.Load(), Translations: s.translations.Load(), QuotaDeferred: s.quotaDeferred.Load(),
	}
}

// finish records the outcome and persists it.
func (s *TranslationService) finish(ctx context.Context, job model.EnrichmentJob, outcomes []model.TranslationOutcome, errorCode string, retryable bool, next time.Time) error {
	s.processed.Add(1)
	s.translations.Add(uint64(len(outcomes)))
	switch {
	case errorCode == "":
		s.done.Add(1)
	case errorCode == "PARTIAL_TRANSLATION":
		s.partial.Add(1)
	case retryable:
		s.retried.Add(1)
	default:
		s.failedFinal.Add(1)
		slog.Warn("translation_job_failed", "job_id", job.ID, "vocabulary_item_id", job.VocabularyItemID, "error_code", errorCode, "attempts", job.Attempts)
	}
	return s.repository.CompleteTranslationJob(ctx, job, outcomes, errorCode, retryable, next)
}

func NewTranslationService(repository repo.TranslationRepository, translator enrich.Translator) *TranslationService {
	return &TranslationService{repository: repository, translator: translator}
}

func (s *TranslationService) ProcessNext(ctx context.Context, now time.Time) (bool, error) {
	if s.repository == nil || s.translator == nil {
		return false, nil
	}
	if now.IsZero() {
		now = time.Now().UTC()
	}
	job, found, err := s.repository.ClaimTranslationJob(ctx, now.UTC())
	if err != nil || !found {
		return found, err
	}
	tasks, err := s.repository.PendingTranslations(ctx, job, maxTranslationsPerJob)
	if err != nil {
		return true, err
	}
	outcomes := make([]model.TranslationOutcome, 0, len(tasks))
	var transientErr error
	failed := 0
	for _, task := range tasks {
		translated, translateErr := s.translator.Translate(ctx, task.Source, job.SourceLanguage, job.TranslationLanguage)
		if translateErr == nil {
			if translated = strings.TrimSpace(translated); translated != "" && len(translated) <= MaxPersonalTextBytes {
				outcomes = append(outcomes, model.TranslationOutcome{TranslationTask: task, Translated: translated})
				continue
			}
			translateErr = enrich.ErrRejected
		}
		if ctx.Err() != nil {
			// Keep the job RUNNING; the claim lease picks it up after shutdown.
			return true, ctx.Err()
		}
		if errors.Is(translateErr, enrich.ErrUnsupportedPair) {
			return true, s.finish(ctx, job, outcomes, "UNSUPPORTED_LANGUAGE_PAIR", false, now)
		}
		if _, quota := enrich.RetryAfter(translateErr); quota {
			// The quota is shared by every remaining text: stop, keep what is done.
			transientErr = translateErr
			break
		}
		// One implausible or rejected text must not hold back the rest.
		failed++
		if !errors.Is(translateErr, enrich.ErrRejected) {
			transientErr = translateErr
		}
	}

	switch {
	case transientErr != nil && (len(outcomes) == 0 || isQuotaError(transientErr)):
		retryable := job.Attempts < maxEnrichmentAttempts
		delay := backoff(job.Attempts)
		if retryAfter, ok := enrich.RetryAfter(transientErr); ok && retryAfter > delay {
			delay = retryAfter
		}
		if delay > 24*time.Hour {
			delay = 24 * time.Hour
		}
		if isQuotaError(transientErr) {
			s.quotaDeferred.Add(1)
		}
		return true, s.finish(ctx, job, outcomes, sanitizeEnrichmentError(transientErr), retryable, now.Add(delay))
	case failed > 0:
		// Done with gaps. The next save of the item queues the job again.
		return true, s.finish(ctx, job, outcomes, "PARTIAL_TRANSLATION", false, now)
	default:
		return true, s.finish(ctx, job, outcomes, "", false, now)
	}
}

func isQuotaError(err error) bool {
	_, ok := enrich.RetryAfter(err)
	return ok
}
