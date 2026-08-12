package app

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/enrich"
	"vade.dev/core/vocab/model"
)

type fakeLexicalRepo struct {
	job       model.EnrichmentJob
	found     bool
	completed model.EnrichmentResult
	failed    string
	retryable bool
	next      time.Time
	requeued  uuid.UUID
	selected  []model.MeaningSelection
}

func (f *fakeLexicalRepo) GetVocabularyDetail(context.Context, uuid.UUID, uuid.UUID) (model.VocabularyDetail, error) {
	return model.VocabularyDetail{}, nil
}
func (f *fakeLexicalRepo) ClaimEnrichmentJob(context.Context, time.Time) (model.EnrichmentJob, bool, error) {
	return f.job, f.found, nil
}
func (f *fakeLexicalRepo) CompleteEnrichment(_ context.Context, _ model.EnrichmentJob, result model.EnrichmentResult, _ time.Time) error {
	f.completed = result
	return nil
}
func (f *fakeLexicalRepo) FailEnrichment(_ context.Context, _ model.EnrichmentJob, code string, retryable bool, next time.Time) error {
	f.failed = code
	f.retryable = retryable
	f.next = next
	return nil
}
func (f *fakeLexicalRepo) RequeueEnrichment(_ context.Context, _ uuid.UUID, id uuid.UUID) error {
	f.requeued = id
	return nil
}
func (f *fakeLexicalRepo) SetMeaningSelection(_ context.Context, _ uuid.UUID, _ uuid.UUID, selections []model.MeaningSelection) error {
	f.selected = selections
	return nil
}

type fakeEnricher struct {
	result model.EnrichmentResult
	err    error
}

func (f fakeEnricher) Name() string { return "fake" }
func (f fakeEnricher) Enrich(context.Context, enrich.Request) (model.EnrichmentResult, error) {
	return f.result, f.err
}

func TestLexicalPreviewRanksContextWithoutPersisting(t *testing.T) {
	contextSentence := "The army began its attack at dawn."
	provider := fakeEnricher{result: model.EnrichmentResult{Provider: "fake", Meanings: []model.EnrichedMeaning{
		{MeaningText: "cơn đau", Position: 1, Metadata: []byte(`{"definition_en":"a sudden episode of illness or pain","example_en":"He suffered a heart attack."}`)},
		{MeaningText: "cuộc tấn công", Position: 2, Metadata: []byte(`{"definition_en":"an aggressive military assault against an enemy","example_en":"The army began its attack at dawn."}`)},
	}}}
	service := NewLexicalService(&fakeLexicalRepo{}, provider)
	result, recommended, err := service.PreviewSenses(context.Background(), "attack", "en", "vi", model.ItemTypeWord, &contextSentence)
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Meanings) != 2 || recommended != 2 {
		t.Fatalf("meanings=%+v recommended=%d", result.Meanings, recommended)
	}
}

func TestLexicalServiceProcessesPersistedJob(t *testing.T) {
	repo := &fakeLexicalRepo{found: true, job: model.EnrichmentJob{ID: uuid.New(), VocabularyItemID: uuid.New(), SourceLanguage: "en", TranslationLanguage: "vi", DisplayText: "resilient", EnrichmentVersion: 1, Attempts: 1}}
	provider := fakeEnricher{result: model.EnrichmentResult{Provider: "fake", Meanings: []model.EnrichedMeaning{{MeaningText: "kiên cường", Position: 1}}}}
	service := NewLexicalService(repo, provider)
	processed, err := service.ProcessNext(context.Background(), time.Now())
	if err != nil || !processed {
		t.Fatalf("processed=%v err=%v", processed, err)
	}
	if got := repo.completed.Meanings[0].MeaningText; got != "kiên cường" {
		t.Fatalf("meaning=%q", got)
	}
}

func TestLexicalServiceMarksUnsupportedPairFinal(t *testing.T) {
	repo := &fakeLexicalRepo{found: true, job: model.EnrichmentJob{ID: uuid.New(), VocabularyItemID: uuid.New(), SourceLanguage: "fr", TranslationLanguage: "vi", DisplayText: "bonjour", Attempts: 1}}
	service := NewLexicalService(repo, fakeEnricher{err: enrich.ErrUnsupportedPair})
	processed, err := service.ProcessNext(context.Background(), time.Now())
	if err != nil || !processed {
		t.Fatalf("processed=%v err=%v", processed, err)
	}
	if repo.failed != "UNSUPPORTED_LANGUAGE_PAIR" {
		t.Fatalf("failure code=%q", repo.failed)
	}
}

func TestLexicalServiceHonorsProviderRetryAfter(t *testing.T) {
	now := time.Date(2026, 8, 9, 16, 0, 0, 0, time.UTC)
	repo := &fakeLexicalRepo{found: true, job: model.EnrichmentJob{ID: uuid.New(), VocabularyItemID: uuid.New(), SourceLanguage: "en", TranslationLanguage: "vi", DisplayText: "rate", Attempts: 1}}
	providerErr := &enrich.RetryAfterError{After: 45 * time.Minute, Err: enrich.ErrUnavailable}
	service := NewLexicalService(repo, fakeEnricher{err: providerErr})
	processed, err := service.ProcessNext(context.Background(), now)
	if err != nil || !processed {
		t.Fatalf("processed=%v err=%v", processed, err)
	}
	if !repo.retryable || !repo.next.Equal(now.Add(45*time.Minute)) {
		t.Fatalf("retryable=%v next=%s", repo.retryable, repo.next)
	}
}

func TestLexicalServiceMarksRejectedProviderRequestFinal(t *testing.T) {
	repo := &fakeLexicalRepo{found: true, job: model.EnrichmentJob{ID: uuid.New(), VocabularyItemID: uuid.New(), SourceLanguage: "en", TranslationLanguage: "vi", DisplayText: "bad", Attempts: 1}}
	service := NewLexicalService(repo, fakeEnricher{err: enrich.ErrRejected})
	processed, err := service.ProcessNext(context.Background(), time.Now())
	if err != nil || !processed {
		t.Fatalf("processed=%v err=%v", processed, err)
	}
	if repo.retryable || repo.failed != "PROVIDER_REJECTED" {
		t.Fatalf("retryable=%v failure=%q", repo.retryable, repo.failed)
	}
}

func TestLexicalServiceLeavesClaimForLeaseRecoveryOnCancellation(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	repo := &fakeLexicalRepo{found: true, job: model.EnrichmentJob{ID: uuid.New(), VocabularyItemID: uuid.New(), SourceLanguage: "en", TranslationLanguage: "vi", DisplayText: "shutdown", Attempts: 1}}
	service := NewLexicalService(repo, fakeEnricher{err: context.Canceled})
	processed, err := service.ProcessNext(ctx, time.Now())
	if !processed || !errors.Is(err, context.Canceled) {
		t.Fatalf("processed=%v err=%v", processed, err)
	}
	if repo.failed != "" {
		t.Fatalf("cancelled job was mutated as failure=%q", repo.failed)
	}
}

func TestMeaningSelectionRejectsMultiplePrimary(t *testing.T) {
	repo := &fakeLexicalRepo{}
	service := NewLexicalService(repo, nil)
	err := service.SelectMeanings(context.Background(), uuid.New(), uuid.New(), []model.MeaningSelection{
		{MeaningID: uuid.New(), Selected: true, IsPrimary: true},
		{MeaningID: uuid.New(), Selected: true, IsPrimary: true},
	})
	if !errors.Is(err, ErrInvalidLexicalRequest) {
		t.Fatalf("err=%v", err)
	}
}
