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
	topics, err := service.List(context.Background(), userID, "en", "vi")
	if err != nil {
		t.Fatal(err)
	}
	if len(topics) != 8 {
		t.Fatalf("topics=%d", len(topics))
	}
	var work model.TopicSummary
	for _, topic := range topics {
		if topic.Slug == "work" {
			work = topic
		}
	}
	if work.WordCount != 10 || work.SavedCount != 1 {
		t.Fatalf("work=%+v", work)
	}
	detail, err := service.Detail(context.Background(), userID, "work", "en", "vi")
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range detail.Entries {
		if entry.ID == "deadline" && !entry.Saved {
			t.Fatal("deadline was not marked saved")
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
	var metadata map[string]string
	if err := json.Unmarshal(got.Metadata, &metadata); err != nil {
		t.Fatal(err)
	}
	if metadata["origin"] != "CURATED_TOPIC" || metadata["topic_slug"] != "work" || metadata["topic_entry_id"] != "feedback" {
		t.Fatalf("metadata=%v", metadata)
	}
}

func TestTopicSaveRejectsUnknownEntriesAndPair(t *testing.T) {
	service := NewTopicService(&topicRepoFake{saved: map[string]uuid.UUID{}}, &topicCaptureFake{})
	if _, err := service.Save(context.Background(), uuid.New(), "work", []string{"missing"}, "en", "vi", time.Now()); err != ErrInvalidTopicRequest {
		t.Fatalf("unknown entry err=%v", err)
	}
	if topics, err := service.List(context.Background(), uuid.New(), "en", "ja"); err != nil || len(topics) != 0 {
		t.Fatalf("unsupported pair topics=%v err=%v", topics, err)
	}
	if _, err := service.Detail(context.Background(), uuid.New(), "work", "en", "ja"); err != ErrTopicNotFound {
		t.Fatalf("unsupported pair detail err=%v", err)
	}
}
