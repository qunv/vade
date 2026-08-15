package app

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
)

type topicRepoFake struct {
	saved map[string]uuid.UUID
}

func (r *topicRepoFake) SavedTopicTerms(_ context.Context, _ uuid.UUID, _, _ model.LanguageCode, normalizedTerms []string) (map[string]uuid.UUID, error) {
	out := map[string]uuid.UUID{}
	for _, term := range normalizedTerms {
		if id, ok := r.saved[term]; ok {
			out[term] = id
		}
	}
	return out, nil
}

type topicCaptureFake struct {
	captures []model.Capture
}

func (c *topicCaptureFake) Capture(_ context.Context, _ uuid.UUID, capture model.Capture) (model.CaptureResult, error) {
	c.captures = append(c.captures, capture)
	return model.CaptureResult{UserVocabularyID: uuid.New()}, nil
}

func TestTopicListAndDetailReflectSavedLibraryState(t *testing.T) {
	savedID := uuid.New()
	service := NewTopicService(&topicRepoFake{saved: map[string]uuid.UUID{"deadline": savedID}}, &topicCaptureFake{})
	userID := uuid.New()
	catalog, err := service.List(context.Background(), userID, "en", "vi")
	if err != nil {
		t.Fatal(err)
	}
	if len(catalog.Items) != 8 {
		t.Fatalf("topics=%d", len(catalog.Items))
	}
	if catalog.CatalogVersion != "2026-08-15.3" || catalog.FrequencySource.ID != "wordfreq" || catalog.FrequencySource.Version != "3.1.1" || catalog.CEFRSource != nil {
		t.Fatalf("catalog provenance=%+v", catalog.TopicCatalogMeta)
	}
	var work model.TopicSummary
	for _, topic := range catalog.Items {
		if topic.Slug == "work" {
			work = topic
		}
	}
	if work.WordCount != 20 || work.SavedCount != 1 {
		t.Fatalf("work=%+v", work)
	}
	detail, err := service.Detail(context.Background(), userID, "work", "en", "vi")
	if err != nil {
		t.Fatal(err)
	}
	if detail.FrequencySource.ID != "wordfreq" || detail.CatalogVersion != catalog.CatalogVersion {
		t.Fatalf("detail provenance=%+v", detail.TopicCatalogMeta)
	}
	if len(detail.Entries) != TopicBatchSize || detail.RemainingCount != 19 || !detail.HasMore || detail.BatchSize != TopicBatchSize || detail.Entries[0].FrequencyZipf < detail.Entries[len(detail.Entries)-1].FrequencyZipf {
		t.Fatalf("unexpected topic batch: %+v", detail)
	}
	for _, entry := range detail.Entries {
		if entry.ID == "deadline" || entry.Saved {
			t.Fatalf("saved entry leaked into unsaved batch: %+v", entry)
		}
		if entry.FrequencyZipf <= 0 || entry.FrequencyBand != frequencyBandForZipf(entry.FrequencyZipf) {
			t.Fatalf("entry frequency evidence=%+v", entry)
		}
	}
}

func TestTopicSaveSkipsExistingAndUsesNormalCapturePipeline(t *testing.T) {
	capture := &topicCaptureFake{}
	service := NewTopicService(&topicRepoFake{saved: map[string]uuid.UUID{"deadline": uuid.New()}}, capture)
	result, err := service.Save(context.Background(), uuid.New(), "work", []string{"deadline", "feedback"}, "en", "vi", time.Date(2026, 8, 15, 8, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatal(err)
	}
	if len(result.AddedIDs) != 1 || result.AddedIDs[0] != "feedback" || len(result.AlreadySavedIDs) != 1 || result.AlreadySavedIDs[0] != "deadline" {
		t.Fatalf("result=%+v", result)
	}
	if len(capture.captures) != 1 {
		t.Fatalf("captures=%d", len(capture.captures))
	}
	got := capture.captures[0]
	if got.DisplayText != "feedback" || got.SourceType != model.SourceTypeManual || got.SourceLanguage != "en" || got.TranslationLanguage != "vi" || got.ClientCaptureID == uuid.Nil {
		t.Fatalf("capture=%+v", got)
	}
	var metadata map[string]any
	if err := json.Unmarshal(got.Metadata, &metadata); err != nil {
		t.Fatal(err)
	}
	if metadata["origin"] != "CURATED_TOPIC" || metadata["topic_slug"] != "work" || metadata["topic_entry_id"] != "feedback" || metadata["topic_catalog_version"] != "2026-08-15.3" || metadata["frequency_source"] != "wordfreq" || metadata["frequency_source_version"] != "3.1.1" {
		t.Fatalf("metadata=%v", metadata)
	}
	if metadata["frequency_zipf"] == nil || metadata["frequency_band"] == nil {
		t.Fatalf("frequency provenance missing: %v", metadata)
	}
}

func TestTopicDetailRefillsNextTenAfterCurrentBatchIsSaved(t *testing.T) {
	repo := &topicRepoFake{saved: map[string]uuid.UUID{}}
	service := NewTopicService(repo, &topicCaptureFake{})
	userID := uuid.New()
	first, err := service.Detail(context.Background(), userID, "technology", "en", "vi")
	if err != nil {
		t.Fatal(err)
	}
	if len(first.Entries) != TopicBatchSize || first.RemainingCount != 20 || !first.HasMore {
		t.Fatalf("first=%+v", first)
	}
	firstIDs := map[string]struct{}{}
	for _, entry := range first.Entries {
		firstIDs[entry.ID] = struct{}{}
		repo.saved[NormalizeText(entry.Text)] = uuid.New()
	}
	second, err := service.Detail(context.Background(), userID, "technology", "en", "vi")
	if err != nil {
		t.Fatal(err)
	}
	if second.SavedCount != 10 || second.RemainingCount != 10 || second.HasMore || len(second.Entries) != TopicBatchSize {
		t.Fatalf("second=%+v", second)
	}
	for _, entry := range second.Entries {
		if _, duplicate := firstIDs[entry.ID]; duplicate {
			t.Fatalf("saved first-batch entry reappeared: %s", entry.ID)
		}
	}
}

func TestTopicSaveRejectsUnknownEntriesAndPair(t *testing.T) {
	service := NewTopicService(&topicRepoFake{saved: map[string]uuid.UUID{}}, &topicCaptureFake{})
	if _, err := service.Save(context.Background(), uuid.New(), "work", []string{"missing"}, "en", "vi", time.Now()); err != ErrInvalidTopicRequest {
		t.Fatalf("unknown entry err=%v", err)
	}
	if catalog, err := service.List(context.Background(), uuid.New(), "en", "ja"); err != nil || len(catalog.Items) != 0 {
		t.Fatalf("unsupported pair topics=%v err=%v", catalog, err)
	}
	if _, err := service.Detail(context.Background(), uuid.New(), "work", "en", "ja"); err != ErrTopicNotFound {
		t.Fatalf("unsupported pair detail err=%v", err)
	}
}
