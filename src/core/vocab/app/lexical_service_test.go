package app

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/enrich"
	"vade.dev/core/vocab/model"
)

type fakeLexicalRepo struct {
	job           model.EnrichmentJob
	found         bool
	cached        model.EnrichmentResult
	cacheFound    bool
	cacheStatus   model.EnrichmentStatus
	cacheErr      error
	cacheWrites   int
	cacheWrite    model.EnrichmentResult
	cacheText     string
	cacheNorm     string
	cacheWriteErr error
	completed     model.EnrichmentResult
	failed        string
	retryable     bool
	next          time.Time
	requeued      uuid.UUID
	selected      []model.MeaningSelection
}

func (f *fakeLexicalRepo) GetVocabularyDetail(context.Context, uuid.UUID, uuid.UUID) (model.VocabularyDetail, error) {
	return model.VocabularyDetail{}, nil
}
func (f *fakeLexicalRepo) FindCachedEnrichment(context.Context, string, model.LanguageCode, model.LanguageCode, model.VocabularyItemType) (model.EnrichmentResult, model.EnrichmentStatus, bool, error) {
	return f.cached, f.cacheStatus, f.cacheFound, f.cacheErr
}
func (f *fakeLexicalRepo) CacheEnrichment(_ context.Context, displayText, normalizedText string, _ model.LanguageCode, _ model.LanguageCode, _ model.VocabularyItemType, result model.EnrichmentResult, _ time.Time) error {
	f.cacheWrites++
	f.cacheWrite = result
	f.cacheText = displayText
	f.cacheNorm = normalizedText
	if f.cacheWriteErr != nil {
		return f.cacheWriteErr
	}
	f.cached = result
	f.cacheFound = true
	f.cacheStatus = model.EnrichmentReady
	if result.Partial {
		f.cacheStatus = model.EnrichmentPartial
	}
	return nil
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
	calls  *int
}

type blockingEnricher struct {
	calls   atomic.Int64
	started chan struct{}
	release chan struct{}
	once    sync.Once
	result  model.EnrichmentResult
}

func (b *blockingEnricher) Name() string { return "blocking" }
func (b *blockingEnricher) Enrich(context.Context, enrich.Request) (model.EnrichmentResult, error) {
	b.calls.Add(1)
	b.once.Do(func() { close(b.started) })
	<-b.release
	return b.result, nil
}

func (f fakeEnricher) Name() string { return "fake" }
func (f fakeEnricher) Enrich(context.Context, enrich.Request) (model.EnrichmentResult, error) {
	if f.calls != nil {
		(*f.calls)++
	}
	return f.result, f.err
}

func TestLexicalPreviewRanksContextAndCachesProviderResult(t *testing.T) {
	contextSentence := "The army began its attack at dawn."
	calls := 0
	provider := fakeEnricher{calls: &calls, result: model.EnrichmentResult{Provider: "fake", Meanings: []model.EnrichedMeaning{
		{MeaningText: "cơn đau", Position: 1, Metadata: []byte(`{"definition_en":"a sudden episode of illness or pain","example_en":"He suffered a heart attack."}`)},
		{MeaningText: "cuộc tấn công", Position: 2, Metadata: []byte(`{"definition_en":"an aggressive military assault against an enemy","example_en":"The army began its attack at dawn."}`)},
	}}}
	repo := &fakeLexicalRepo{}
	service := NewLexicalService(repo, provider)
	result, recommended, err := service.PreviewSenses(context.Background(), "attack", "en", "vi", model.ItemTypeWord, &contextSentence)
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Meanings) != 2 || recommended != 2 {
		t.Fatalf("meanings=%+v recommended=%d", result.Meanings, recommended)
	}
	if calls != 1 {
		t.Fatalf("provider calls=%d, want 1 on cache miss", calls)
	}
	if repo.cacheWrites != 1 || repo.cacheText != "attack" || repo.cacheNorm != "attack" || repo.cacheWrite.Provider != "fake" {
		t.Fatalf("provider result was not cached: writes=%d text=%q normalized=%q result=%+v", repo.cacheWrites, repo.cacheText, repo.cacheNorm, repo.cacheWrite)
	}
	second, secondRecommended, err := service.PreviewSenses(context.Background(), "attack", "en", "vi", model.ItemTypeWord, &contextSentence)
	if err != nil {
		t.Fatal(err)
	}
	if calls != 1 || repo.cacheWrites != 1 || second.Provider != "fake" || secondRecommended != 2 {
		t.Fatalf("second preview did not reuse cache: provider_calls=%d cache_writes=%d result=%+v recommended=%d", calls, repo.cacheWrites, second, secondRecommended)
	}
}

func TestRecommendMeaningPositionRequiresConfidentContextEvidence(t *testing.T) {
	inflationContext := "A key inflation reading showed prices moderating across goods and services ahead of an interest rate decision."
	inflation := model.EnrichmentResult{Meanings: []model.EnrichedMeaning{
		{MeaningText: "sự phồng", Position: 1, Metadata: []byte(`{"definition_en":"An act or state of expansion or increase in size by injection of a gas.","example_en":"The inflation of the balloon took five hours."}`)},
		{MeaningText: "lạm phát", Position: 2, Metadata: []byte(`{"definition_en":"An increase in the general level of prices or in the cost of living."}`)},
	}}
	position, confident := RecommendMeaningPosition(inflation, &inflationContext)
	if !confident || position != 2 {
		t.Fatalf("inflation position=%d confident=%v", position, confident)
	}

	strikeContext := "The George Washington strike group departed Vietnam, the Navy said in a statement."
	strike := model.EnrichmentResult{Meanings: []model.EnrichedMeaning{
		{MeaningText: "bóng chày", Position: 1, Metadata: []byte(`{"definition_en":"A status resulting from a batter missing a pitch in the strike zone."}`)},
		{MeaningText: "bowling", Position: 2, Metadata: []byte(`{"definition_en":"The act of knocking down all ten pins on the first roll of a frame."}`)},
		{MeaningText: "đình công", Position: 3, Metadata: []byte(`{"definition_en":"A work stoppage as a form of protest."}`)},
	}}
	position, confident = RecommendMeaningPosition(strike, &strikeContext)
	if confident || position != 1 {
		t.Fatalf("strike position=%d confident=%v; low-confidence context should keep canonical default", position, confident)
	}
}

func TestLexicalPreviewCoalescesConcurrentCacheMisses(t *testing.T) {
	provider := &blockingEnricher{
		started: make(chan struct{}),
		release: make(chan struct{}),
		result:  model.EnrichmentResult{Provider: "blocking", Meanings: []model.EnrichedMeaning{{MeaningText: "thử nghiệm", Position: 1}}},
	}
	service := NewLexicalService(nil, provider)
	const callers = 8
	start := make(chan struct{})
	errs := make(chan error, callers)
	for i := 0; i < callers; i++ {
		go func() {
			<-start
			_, _, err := service.PreviewSenses(context.Background(), "test", "en", "vi", model.ItemTypeWord, nil)
			errs <- err
		}()
	}
	close(start)
	select {
	case <-provider.started:
	case <-time.After(time.Second):
		t.Fatal("provider did not start")
	}
	// Keep the first call in flight long enough for the other callers to join
	// the lexical singleflight group instead of starting their own provider work.
	time.Sleep(30 * time.Millisecond)
	close(provider.release)
	for i := 0; i < callers; i++ {
		if err := <-errs; err != nil {
			t.Fatal(err)
		}
	}
	if provider.calls.Load() != 1 {
		t.Fatalf("provider calls=%d, want one shared cache-miss lookup", provider.calls.Load())
	}
}

func TestLexicalPreviewUsesDatabaseCacheBeforeProvider(t *testing.T) {
	contextSentence := "The army began its attack at dawn."
	calls := 0
	repo := &fakeLexicalRepo{cacheFound: true, cacheStatus: model.EnrichmentReady, cached: model.EnrichmentResult{Provider: "cached-provider", Meanings: []model.EnrichedMeaning{
		{MeaningText: "cơn đau", Position: 1, Metadata: []byte(`{"definition_en":"a sudden episode of illness or pain","example_en":"He suffered a heart attack."}`)},
		{MeaningText: "cuộc tấn công", Position: 2, Synonyms: []string{"assault"}, Metadata: []byte(`{"definition_en":"an aggressive military assault against an enemy","example_en":"The army began its attack at dawn."}`)},
	}}}
	provider := fakeEnricher{calls: &calls, err: errors.New("provider should not be called on database cache hit")}
	service := NewLexicalService(repo, provider)
	result, recommended, err := service.PreviewSenses(context.Background(), " Attack ", "en", "vi", model.ItemTypeWord, &contextSentence)
	if err != nil {
		t.Fatal(err)
	}
	if result.Provider != "cached-provider" || len(result.Meanings) != 2 || result.Meanings[1].Synonyms[0] != "assault" || recommended != 2 {
		t.Fatalf("cached preview=%+v recommended=%d", result, recommended)
	}
	if calls != 0 {
		t.Fatalf("provider calls=%d, want 0 on database cache hit", calls)
	}
}

func TestLexicalPreviewDoesNotBypassPendingEnrichment(t *testing.T) {
	calls := 0
	repo := &fakeLexicalRepo{cacheFound: true, cacheStatus: model.EnrichmentPending}
	provider := fakeEnricher{calls: &calls, result: model.EnrichmentResult{Provider: "fake", Meanings: []model.EnrichedMeaning{{MeaningText: "should not be used", Position: 1}}}}
	service := NewLexicalService(repo, provider)
	_, _, err := service.PreviewSenses(context.Background(), "attack", "en", "vi", model.ItemTypeWord, nil)
	if !errors.Is(err, enrich.ErrUnavailable) {
		t.Fatalf("err=%v, want provider unavailable while persisted enrichment is pending", err)
	}
	if calls != 0 {
		t.Fatalf("provider calls=%d, want 0 while persisted enrichment is pending", calls)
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
