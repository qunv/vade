package app

import (
	"context"
	"encoding/json"
	"errors"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
	"golang.org/x/sync/errgroup"
	"vade.dev/core/vocab/model"
	"vade.dev/core/vocab/repo"
)

var (
	ErrInvalidTopicRequest = errors.New("invalid topic request")
	ErrTopicNotFound       = errors.New("vocabulary topic not found")
)

const (
	MaxTopicSaveEntries  = 50
	TopicBatchSize       = 10
	TopicSaveConcurrency = 4
)

type topicCapturer interface {
	Capture(ctx context.Context, userID uuid.UUID, capture model.Capture) (model.CaptureResult, error)
}

type TopicService struct {
	repository repo.TopicRepository
	capturer   topicCapturer
}

func NewTopicService(repository repo.TopicRepository, capturer topicCapturer) *TopicService {
	return &TopicService{repository: repository, capturer: capturer}
}

func (s *TopicService) List(ctx context.Context, userID uuid.UUID, sourceLanguage, translationLanguage model.LanguageCode) (model.TopicCatalog, error) {
	sourceLanguage, translationLanguage, err := normalizeTopicLanguages(userID, sourceLanguage, translationLanguage)
	if err != nil {
		return model.TopicCatalog{}, err
	}
	meta, supported, err := topicCatalogMeta(sourceLanguage, translationLanguage)
	if err != nil {
		return model.TopicCatalog{}, err
	}
	definitions, err := topicDefinitionsForPair(sourceLanguage, translationLanguage)
	if err != nil {
		return model.TopicCatalog{}, err
	}
	if !supported || len(definitions) == 0 {
		return model.TopicCatalog{Items: []model.TopicSummary{}}, nil
	}
	terms := make([]string, 0, len(definitions)*10)
	for _, definition := range definitions {
		for _, entry := range definition.Entries {
			terms = append(terms, NormalizeText(entry.Text))
		}
	}
	saved, err := s.repository.SavedTopicTerms(ctx, userID, sourceLanguage, translationLanguage, terms)
	if err != nil {
		return model.TopicCatalog{}, err
	}
	out := make([]model.TopicSummary, 0, len(definitions))
	for _, definition := range definitions {
		savedCount := 0
		for _, entry := range definition.Entries {
			if _, ok := saved[NormalizeText(entry.Text)]; ok {
				savedCount++
			}
		}
		out = append(out, model.TopicSummary{Slug: definition.Slug, SourceLanguage: sourceLanguage, TranslationLanguage: translationLanguage, WordCount: len(definition.Entries), SavedCount: savedCount})
	}
	return model.TopicCatalog{TopicCatalogMeta: meta, Items: out}, nil
}

func (s *TopicService) Detail(ctx context.Context, userID uuid.UUID, slug string, sourceLanguage, translationLanguage model.LanguageCode) (model.TopicDetail, error) {
	sourceLanguage, translationLanguage, err := normalizeTopicLanguages(userID, sourceLanguage, translationLanguage)
	if err != nil {
		return model.TopicDetail{}, err
	}
	definition, ok, err := topicDefinitionBySlug(strings.ToLower(strings.TrimSpace(slug)), sourceLanguage, translationLanguage)
	if err != nil {
		return model.TopicDetail{}, err
	}
	if !ok {
		return model.TopicDetail{}, ErrTopicNotFound
	}
	terms := make([]string, 0, len(definition.Entries))
	for _, entry := range definition.Entries {
		terms = append(terms, NormalizeText(entry.Text))
	}
	saved, err := s.repository.SavedTopicTerms(ctx, userID, sourceLanguage, translationLanguage, terms)
	if err != nil {
		return model.TopicDetail{}, err
	}
	meta, _, err := topicCatalogMeta(sourceLanguage, translationLanguage)
	if err != nil {
		return model.TopicDetail{}, err
	}
	ordered := append([]model.TopicEntry(nil), definition.Entries...)
	sort.SliceStable(ordered, func(i, j int) bool { return ordered[i].FrequencyZipf > ordered[j].FrequencyZipf })
	unsaved := make([]model.TopicEntry, 0, len(ordered))
	savedCount := 0
	for _, entry := range ordered {
		if _, ok := saved[NormalizeText(entry.Text)]; ok {
			savedCount++
			continue
		}
		entry.Saved = false
		unsaved = append(unsaved, entry)
	}
	batchSize := TopicBatchSize
	if len(unsaved) < batchSize {
		batchSize = len(unsaved)
	}
	entries := append([]model.TopicEntry(nil), unsaved[:batchSize]...)
	return model.TopicDetail{
		TopicSummary: model.TopicSummary{
			Slug: definition.Slug, SourceLanguage: sourceLanguage, TranslationLanguage: translationLanguage,
			WordCount: len(ordered), SavedCount: savedCount,
		},
		TopicCatalogMeta: meta,
		Entries:          entries,
		RemainingCount:   len(unsaved),
		BatchSize:        TopicBatchSize,
		HasMore:          len(unsaved) > len(entries),
	}, nil
}

func (s *TopicService) Save(ctx context.Context, userID uuid.UUID, slug string, entryIDs []string, sourceLanguage, translationLanguage model.LanguageCode, now time.Time) (model.TopicSaveResult, error) {
	sourceLanguage, translationLanguage, err := normalizeTopicLanguages(userID, sourceLanguage, translationLanguage)
	if err != nil || len(entryIDs) == 0 || len(entryIDs) > MaxTopicSaveEntries {
		return model.TopicSaveResult{}, ErrInvalidTopicRequest
	}
	definition, ok, err := topicDefinitionBySlug(strings.ToLower(strings.TrimSpace(slug)), sourceLanguage, translationLanguage)
	if err != nil {
		return model.TopicSaveResult{}, err
	}
	if !ok {
		return model.TopicSaveResult{}, ErrTopicNotFound
	}
	requested := make(map[string]struct{}, len(entryIDs))
	for _, raw := range entryIDs {
		id := strings.TrimSpace(raw)
		if id == "" {
			return model.TopicSaveResult{}, ErrInvalidTopicRequest
		}
		requested[id] = struct{}{}
	}
	selected := make([]model.TopicEntry, 0, len(requested))
	for _, entry := range definition.Entries {
		if _, ok := requested[entry.ID]; ok {
			selected = append(selected, entry)
			delete(requested, entry.ID)
		}
	}
	if len(requested) != 0 || len(selected) == 0 {
		return model.TopicSaveResult{}, ErrInvalidTopicRequest
	}
	terms := make([]string, 0, len(selected))
	for _, entry := range selected {
		terms = append(terms, NormalizeText(entry.Text))
	}
	saved, err := s.repository.SavedTopicTerms(ctx, userID, sourceLanguage, translationLanguage, terms)
	if err != nil {
		return model.TopicSaveResult{}, err
	}
	if now.IsZero() {
		now = time.Now().UTC()
	} else {
		now = now.UTC()
	}
	meta, _, err := topicCatalogMeta(sourceLanguage, translationLanguage)
	if err != nil {
		return model.TopicSaveResult{}, err
	}
	result := model.TopicSaveResult{UserVocabulary: map[string]uuid.UUID{}}
	type pendingCapture struct {
		entry   model.TopicEntry
		capture model.Capture
	}
	pending := make([]pendingCapture, 0, len(selected))
	for _, entry := range selected {
		normalized := NormalizeText(entry.Text)
		if userVocabularyID, ok := saved[normalized]; ok {
			result.AlreadySavedIDs = append(result.AlreadySavedIDs, entry.ID)
			result.UserVocabulary[entry.ID] = userVocabularyID
			continue
		}
		metadata, _ := json.Marshal(map[string]any{
			"origin": "CURATED_TOPIC", "topic_slug": definition.Slug, "topic_entry_id": entry.ID,
			"topic_catalog_version": meta.CatalogVersion,
			"frequency_source":      meta.FrequencySource.ID, "frequency_source_version": meta.FrequencySource.Version,
			"frequency_zipf": entry.FrequencyZipf, "frequency_band": entry.FrequencyBand,
		})
		pending = append(pending, pendingCapture{entry: entry, capture: model.Capture{
			ClientCaptureID: uuid.New(), SourceLanguage: sourceLanguage, TranslationLanguage: translationLanguage,
			ItemType: entry.ItemType, DisplayText: entry.Text, SourceType: model.SourceTypeManual,
			Metadata: metadata, AnchorData: []byte("{}"), CapturedAt: now,
		}})
	}
	captureResults := make([]model.CaptureResult, len(pending))
	group, groupCtx := errgroup.WithContext(ctx)
	group.SetLimit(TopicSaveConcurrency)
	for index := range pending {
		index := index
		group.Go(func() error {
			capture, captureErr := s.capturer.Capture(groupCtx, userID, pending[index].capture)
			if captureErr != nil {
				return captureErr
			}
			captureResults[index] = capture
			return nil
		})
	}
	if err := group.Wait(); err != nil {
		return model.TopicSaveResult{}, err
	}
	for index, item := range pending {
		result.AddedIDs = append(result.AddedIDs, item.entry.ID)
		result.UserVocabulary[item.entry.ID] = captureResults[index].UserVocabularyID
	}
	return result, nil
}

func normalizeTopicLanguages(userID uuid.UUID, sourceLanguage, translationLanguage model.LanguageCode) (model.LanguageCode, model.LanguageCode, error) {
	if userID == uuid.Nil {
		return "", "", ErrInvalidTopicRequest
	}
	sourceLanguage = model.LanguageCode(strings.ToLower(strings.TrimSpace(string(sourceLanguage))))
	translationLanguage = model.LanguageCode(strings.ToLower(strings.TrimSpace(string(translationLanguage))))
	if !sourceLanguage.Valid() || !translationLanguage.Valid() {
		return "", "", ErrInvalidTopicRequest
	}
	return sourceLanguage, translationLanguage, nil
}
