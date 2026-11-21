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

type fakeTranslationRepository struct {
	job       model.EnrichmentJob
	found     bool
	tasks     []model.TranslationTask
	outcomes  []model.TranslationOutcome
	errorCode string
	retryable bool
	next      time.Time
	completed int
}

func (f *fakeTranslationRepository) ClaimTranslationJob(context.Context, time.Time) (model.EnrichmentJob, bool, error) {
	return f.job, f.found, nil
}

func (f *fakeTranslationRepository) PendingTranslations(_ context.Context, _ model.EnrichmentJob, limit int) ([]model.TranslationTask, error) {
	if len(f.tasks) > limit {
		return f.tasks[:limit], nil
	}
	return f.tasks, nil
}

func (f *fakeTranslationRepository) CompleteTranslationJob(_ context.Context, _ model.EnrichmentJob, outcomes []model.TranslationOutcome, errorCode string, retryable bool, next time.Time) error {
	f.outcomes, f.errorCode, f.retryable, f.next = outcomes, errorCode, retryable, next
	f.completed++
	return nil
}

type fakeTranslator struct {
	results map[string]string
	errs    map[string]error
	calls   []string
}

func (f *fakeTranslator) Translate(_ context.Context, text string, _, _ model.LanguageCode) (string, error) {
	f.calls = append(f.calls, text)
	if err, ok := f.errs[text]; ok {
		return "", err
	}
	return f.results[text], nil
}

func translationJob(attempts int) model.EnrichmentJob {
	return model.EnrichmentJob{ID: uuid.New(), VocabularyItemID: uuid.New(), SourceLanguage: "en", TranslationLanguage: "vi", EnrichmentVersion: 2, Attempts: attempts}
}

func task(field model.TranslationField, source string) model.TranslationTask {
	return model.TranslationTask{MeaningID: uuid.New(), Field: field, Source: source}
}

func TestTranslationServiceIdleWithoutJob(t *testing.T) {
	repository := &fakeTranslationRepository{}
	processed, err := NewTranslationService(repository, &fakeTranslator{}).ProcessNext(context.Background(), time.Now())
	if err != nil || processed || repository.completed != 0 {
		t.Fatalf("processed=%v err=%v completed=%d", processed, err, repository.completed)
	}
}

func TestTranslationServiceFillsEveryPendingField(t *testing.T) {
	repository := &fakeTranslationRepository{job: translationJob(1), found: true, tasks: []model.TranslationTask{
		task(model.TranslationFieldDefinition, "a written test"),
		task(model.TranslationFieldExample, "She passed the exam."),
	}}
	translator := &fakeTranslator{results: map[string]string{"a written test": " bài kiểm tra viết ", "She passed the exam.": "Cô ấy đã qua kỳ thi."}}
	processed, err := NewTranslationService(repository, translator).ProcessNext(context.Background(), time.Now())
	if err != nil || !processed {
		t.Fatalf("processed=%v err=%v", processed, err)
	}
	if repository.errorCode != "" || len(repository.outcomes) != 2 || repository.outcomes[0].Translated != "bài kiểm tra viết" {
		t.Fatalf("code=%q outcomes=%+v", repository.errorCode, repository.outcomes)
	}
}

func TestTranslationServiceNothingPendingFinishesWithoutCalls(t *testing.T) {
	repository := &fakeTranslationRepository{job: translationJob(1), found: true}
	translator := &fakeTranslator{}
	if _, err := NewTranslationService(repository, translator).ProcessNext(context.Background(), time.Now()); err != nil {
		t.Fatal(err)
	}
	if len(translator.calls) != 0 || repository.completed != 1 || repository.errorCode != "" {
		t.Fatalf("calls=%v completed=%d code=%q", translator.calls, repository.completed, repository.errorCode)
	}
}

func TestTranslationServiceStopsOnQuotaAndKeepsProgress(t *testing.T) {
	now := time.Date(2026, 11, 21, 8, 0, 0, 0, time.UTC)
	repository := &fakeTranslationRepository{job: translationJob(1), found: true, tasks: []model.TranslationTask{
		task(model.TranslationFieldDefinition, "one"),
		task(model.TranslationFieldExample, "two"),
		task(model.TranslationFieldExample, "three"),
	}}
	quota := &enrich.RetryAfterError{After: 3 * time.Hour, Err: enrich.ErrUnavailable}
	translator := &fakeTranslator{results: map[string]string{"one": "một", "three": "ba"}, errs: map[string]error{"two": quota}}
	if _, err := NewTranslationService(repository, translator).ProcessNext(context.Background(), now); err != nil {
		t.Fatal(err)
	}
	if len(translator.calls) != 2 {
		t.Fatalf("quota must stop the loop, calls=%v", translator.calls)
	}
	if len(repository.outcomes) != 1 || !repository.retryable || repository.errorCode == "" || !repository.next.Equal(now.Add(3*time.Hour)) {
		t.Fatalf("outcomes=%+v retryable=%v code=%q next=%v", repository.outcomes, repository.retryable, repository.errorCode, repository.next)
	}
}

func TestTranslationServiceSkipsRejectedTextAndFinishesPartial(t *testing.T) {
	repository := &fakeTranslationRepository{job: translationJob(1), found: true, tasks: []model.TranslationTask{
		task(model.TranslationFieldDefinition, "odd"),
		task(model.TranslationFieldExample, "fine"),
	}}
	translator := &fakeTranslator{results: map[string]string{"fine": "ổn"}, errs: map[string]error{"odd": enrich.ErrUnavailable}}
	if _, err := NewTranslationService(repository, translator).ProcessNext(context.Background(), time.Now()); err != nil {
		t.Fatal(err)
	}
	if len(repository.outcomes) != 1 || repository.errorCode != "PARTIAL_TRANSLATION" || repository.retryable {
		t.Fatalf("outcomes=%+v code=%q retryable=%v", repository.outcomes, repository.errorCode, repository.retryable)
	}
}

func TestTranslationServiceRetriesWhenEverythingFails(t *testing.T) {
	now := time.Now().UTC()
	repository := &fakeTranslationRepository{job: translationJob(2), found: true, tasks: []model.TranslationTask{task(model.TranslationFieldExample, "down")}}
	translator := &fakeTranslator{errs: map[string]error{"down": enrich.ErrUnavailable}}
	if _, err := NewTranslationService(repository, translator).ProcessNext(context.Background(), now); err != nil {
		t.Fatal(err)
	}
	if !repository.retryable || repository.errorCode != "PROVIDER_UNAVAILABLE" || !repository.next.Equal(now.Add(backoff(2))) {
		t.Fatalf("code=%q retryable=%v next=%v", repository.errorCode, repository.retryable, repository.next)
	}

	repository.job = translationJob(maxEnrichmentAttempts)
	if _, err := NewTranslationService(repository, translator).ProcessNext(context.Background(), now); err != nil {
		t.Fatal(err)
	}
	if repository.retryable {
		t.Fatal("the last attempt must fail final")
	}
}

func TestTranslationServiceUnsupportedPairIsFinal(t *testing.T) {
	repository := &fakeTranslationRepository{job: translationJob(1), found: true, tasks: []model.TranslationTask{task(model.TranslationFieldExample, "x")}}
	translator := &fakeTranslator{errs: map[string]error{"x": enrich.ErrUnsupportedPair}}
	if _, err := NewTranslationService(repository, translator).ProcessNext(context.Background(), time.Now()); err != nil {
		t.Fatal(err)
	}
	if repository.errorCode != "UNSUPPORTED_LANGUAGE_PAIR" || repository.retryable {
		t.Fatalf("code=%q retryable=%v", repository.errorCode, repository.retryable)
	}
}

func TestTranslationServiceLeavesJobRunningOnShutdown(t *testing.T) {
	repository := &fakeTranslationRepository{job: translationJob(1), found: true, tasks: []model.TranslationTask{task(model.TranslationFieldExample, "x")}}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	translator := &fakeTranslator{errs: map[string]error{"x": context.Canceled}}
	_, err := NewTranslationService(repository, translator).ProcessNext(ctx, time.Now())
	if !errors.Is(err, context.Canceled) || repository.completed != 0 {
		t.Fatalf("err=%v completed=%d", err, repository.completed)
	}
}

func TestTranslationServiceCountsOutcomes(t *testing.T) {
	repository := &fakeTranslationRepository{job: translationJob(1), found: true, tasks: []model.TranslationTask{task(model.TranslationFieldExample, "a")}}
	translator := &fakeTranslator{results: map[string]string{"a": "một"}}
	service := NewTranslationService(repository, translator)
	if _, err := service.ProcessNext(context.Background(), time.Now()); err != nil {
		t.Fatal(err)
	}
	translator.errs = map[string]error{"a": &enrich.RetryAfterError{After: time.Hour, Err: enrich.ErrUnavailable}}
	if _, err := service.ProcessNext(context.Background(), time.Now()); err != nil {
		t.Fatal(err)
	}
	stats := service.Stats()
	if stats.Processed != 2 || stats.Done != 1 || stats.Retried != 1 || stats.QuotaDeferred != 1 || stats.Translations != 1 {
		t.Fatalf("stats=%+v", stats)
	}
}
