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
func (f *fakeLexicalRepo) FailEnrichment(_ context.Context, _ model.EnrichmentJob, code string, _ bool, _ time.Time) error {
	f.failed = code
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
