package app

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
)

type fakeVocabularyRepo struct {
	capture model.Capture
	result  model.CaptureResult
}

func (f *fakeVocabularyRepo) SaveCapture(_ context.Context, _ uuid.UUID, capture model.Capture) (model.CaptureResult, error) {
	f.capture = capture
	return f.result, nil
}

func (f *fakeVocabularyRepo) ListUserVocabulary(_ context.Context, _ uuid.UUID, _ int, _ *model.VocabularyCursor) (model.VocabularyPage, error) {
	return model.VocabularyPage{}, nil
}

func TestNormalizeText(t *testing.T) {
	tests := map[string]string{
		"  Resilient  ":        "resilient",
		"Hello\t\nWorld":       "hello world",
		"  multiple   spaces ": "multiple spaces",
	}
	for input, expected := range tests {
		if actual := NormalizeText(input); actual != expected {
			t.Fatalf("NormalizeText(%q) = %q, want %q", input, actual, expected)
		}
	}
}

func TestCaptureNormalizesDefaultsAndUTC(t *testing.T) {
	repository := &fakeVocabularyRepo{result: model.CaptureResult{CardID: uuid.New()}}
	service := NewVocabularyService(repository)
	capturedAt := time.Date(2026, 8, 8, 21, 0, 0, 0, time.FixedZone("ICT", 7*60*60))

	_, err := service.Capture(context.Background(), uuid.New(), model.Capture{
		ClientCaptureID:     uuid.New(),
		SourceLanguage:      " EN ",
		TranslationLanguage: " VI ",
		DisplayText:         "  Resilient  ",
		CapturedAt:          capturedAt,
	})
	if err != nil {
		t.Fatalf("Capture() error = %v", err)
	}
	if repository.capture.NormalizedText != "resilient" || repository.capture.DisplayText != "Resilient" {
		t.Fatalf("unexpected normalized capture: %#v", repository.capture)
	}
	if repository.capture.SourceLanguage != "en" || repository.capture.TranslationLanguage != "vi" {
		t.Fatalf("language codes were not canonicalized: %#v", repository.capture)
	}
	if repository.capture.ItemType != model.ItemTypeWord || repository.capture.SourceType != model.SourceTypeManual {
		t.Fatalf("defaults not applied: %#v", repository.capture)
	}
	if repository.capture.CapturedAt.Location() != time.UTC {
		t.Fatalf("captured_at not converted to UTC: %v", repository.capture.CapturedAt)
	}
}

func TestCaptureRejectsOversizedPayload(t *testing.T) {
	repository := &fakeVocabularyRepo{}
	service := NewVocabularyService(repository)
	oversized := string(make([]byte, MaxVocabularyTextBytes+1))
	_, err := service.Capture(context.Background(), uuid.New(), model.Capture{
		ClientCaptureID: uuid.New(), SourceLanguage: "en", TranslationLanguage: "vi", DisplayText: oversized,
	})
	if err == nil {
		t.Fatal("expected oversized capture to be rejected")
	}
}

func TestCursorRoundTrip(t *testing.T) {
	original := model.VocabularyCursor{LastSavedAt: time.Now().UTC().Truncate(time.Microsecond), ID: uuid.New()}
	encoded, err := EncodeCursor(original)
	if err != nil {
		t.Fatal(err)
	}
	decoded, err := DecodeCursor(encoded)
	if err != nil {
		t.Fatal(err)
	}
	if !decoded.LastSavedAt.Equal(original.LastSavedAt) || decoded.ID != original.ID {
		t.Fatalf("cursor mismatch: got %#v want %#v", decoded, original)
	}
}
