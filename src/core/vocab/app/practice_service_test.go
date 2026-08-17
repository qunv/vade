package app

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
)

type fakePracticeRepo struct {
	recorded []model.PracticeEvent
	items    []model.MistakeSummary
}

func (f *fakePracticeRepo) RecordPracticeEvent(_ context.Context, _ uuid.UUID, event model.PracticeEvent) error {
	f.recorded = append(f.recorded, event)
	return nil
}
func (f *fakePracticeRepo) ListMistakeSummaries(_ context.Context, _ uuid.UUID, _ *model.PracticeDomain, _ int) ([]model.MistakeSummary, error) {
	return f.items, nil
}

func TestPracticeServiceRecordsBoundedUnscoredSignal(t *testing.T) {
	repo := &fakePracticeRepo{}
	service := NewPracticeService(repo)
	duration := 850
	err := service.Record(context.Background(), uuid.New(), model.PracticeEvent{
		Domain: model.PracticeDomainGrammar, Activity: "MULTIPLE_CHOICE", TargetKey: "present-perfect",
		ContrastKey: "past-simple", Correct: false, DurationMS: &duration,
		Metadata: map[string]any{"exercise_id": "pp-vs-past-1"},
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(repo.recorded) != 1 || repo.recorded[0].Correct || repo.recorded[0].OccurredAt.IsZero() {
		t.Fatalf("unexpected practice event: %#v", repo.recorded)
	}
}

func TestPracticeServiceRejectsFreeFormSizedMetadata(t *testing.T) {
	repo := &fakePracticeRepo{}
	service := NewPracticeService(repo)
	longText := make([]byte, 161)
	for i := range longText {
		longText[i] = 'x'
	}
	err := service.Record(context.Background(), uuid.New(), model.PracticeEvent{
		Domain: model.PracticeDomainWriting, Activity: "SELF_CHECK", TargetKey: "sentence-use", Correct: false,
		Metadata: map[string]any{"learner_text": string(longText)},
	})
	if err != ErrInvalidPracticeEvent {
		t.Fatalf("err=%v want=%v", err, ErrInvalidPracticeEvent)
	}
	if len(repo.recorded) != 0 {
		t.Fatal("invalid free-form metadata was persisted")
	}
}

func TestPracticeServiceRejectsNestedMetadata(t *testing.T) {
	repo := &fakePracticeRepo{}
	service := NewPracticeService(repo)
	err := service.Record(context.Background(), uuid.New(), model.PracticeEvent{
		Domain: model.PracticeDomainWriting, Activity: "SELF_CHECK", TargetKey: "sentence-use", Correct: true,
		Metadata: map[string]any{"raw": map[string]any{"text": "private learner writing"}},
	})
	if err != ErrInvalidPracticeEvent || len(repo.recorded) != 0 {
		t.Fatalf("nested metadata err=%v recorded=%d", err, len(repo.recorded))
	}
}

func TestPracticeServiceValidatesMistakeQuery(t *testing.T) {
	repo := &fakePracticeRepo{items: []model.MistakeSummary{{Domain: model.PracticeDomainGrammar, TargetKey: "wish-if-only", Mistakes: 2, LastAttemptAt: time.Now()}}}
	service := NewPracticeService(repo)
	items, err := service.Mistakes(context.Background(), uuid.New(), nil, 0)
	if err != nil || len(items) != 1 {
		t.Fatalf("items=%v err=%v", items, err)
	}
	bad := model.PracticeDomain("UNKNOWN")
	if _, err := service.Mistakes(context.Background(), uuid.New(), &bad, 20); err != ErrInvalidPracticeEvent {
		t.Fatalf("invalid domain err=%v", err)
	}
}
