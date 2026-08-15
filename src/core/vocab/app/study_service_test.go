package app

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
	"vade.dev/core/vocab/srs"
)

type fakeStudyRepo struct {
	prefs    model.LearningPreferences
	found    bool
	tz       string
	counts   model.StudyCounts
	newCards []model.DueCard
	dayStart time.Time
}

func (f *fakeStudyRepo) GetLearningPreferences(context.Context, uuid.UUID) (model.LearningPreferences, bool, error) {
	return f.prefs, f.found, nil
}
func (f *fakeStudyRepo) UpsertLearningPreferences(_ context.Context, _ uuid.UUID, p model.LearningPreferences) (model.LearningPreferences, error) {
	f.prefs = p
	f.found = true
	return p, nil
}
func (f *fakeStudyRepo) GetStudyTimezone(context.Context, uuid.UUID) (string, error) {
	if f.tz == "" {
		return "UTC", nil
	}
	return f.tz, nil
}
func (f *fakeStudyRepo) GetStudyCounts(_ context.Context, _ uuid.UUID, _ time.Time, dayStart time.Time) (model.StudyCounts, error) {
	f.dayStart = dayStart
	return f.counts, nil
}
func (f *fakeStudyRepo) GetNewCards(_ context.Context, _ uuid.UUID, limit int) ([]model.DueCard, error) {
	if limit > len(f.newCards) {
		limit = len(f.newCards)
	}
	return f.newCards[:limit], nil
}

type fakeStudyReviewRepo struct{ due []model.DueCard }

func (f *fakeStudyReviewRepo) GetDueCards(context.Context, uuid.UUID, time.Time, int) ([]model.DueCard, error) {
	return f.due, nil
}
func (f *fakeStudyReviewRepo) GetReviewContext(context.Context, uuid.UUID, uuid.UUID) (model.ReviewContext, error) {
	panic("unused")
}
func (f *fakeStudyReviewRepo) GetReviewResult(context.Context, uuid.UUID, uuid.UUID) (model.ReviewResult, bool, error) {
	panic("unused")
}
func (f *fakeStudyReviewRepo) CommitReview(context.Context, uuid.UUID, model.ReviewCommand, model.ReviewContext, srs.Transition, []model.CardType) (model.ReviewResult, error) {
	panic("unused")
}

type fakeStudyVocabRepo struct {
	page      model.VocabularyPage
	listCalls int
}

func (f *fakeStudyVocabRepo) SaveCapture(context.Context, uuid.UUID, model.Capture) (model.CaptureResult, error) {
	panic("unused")
}
func (f *fakeStudyVocabRepo) ListUserVocabulary(context.Context, uuid.UUID, int, *model.VocabularyCursor) (model.VocabularyPage, error) {
	f.listCalls++
	return f.page, nil
}

func TestStudyHomeRespectsDailyNewAllowanceAndTimezone(t *testing.T) {
	repo := &fakeStudyRepo{found: true, tz: "Asia/Bangkok", prefs: DefaultLearningPreferences(), counts: model.StudyCounts{DueCount: 4, NewCount: 12, IntroducedToday: 7}}
	svc := NewStudyService(repo, &fakeStudyReviewRepo{}, &fakeStudyVocabRepo{})
	now := time.Date(2026, 8, 9, 14, 30, 0, 0, time.UTC)
	home, err := svc.Home(context.Background(), uuid.New(), now)
	if err != nil {
		t.Fatal(err)
	}
	if home.NewAvailable != 3 || home.DueCount != 4 {
		t.Fatalf("home=%+v", home)
	}
	want := time.Date(2026, 8, 8, 17, 0, 0, 0, time.UTC)
	if !repo.dayStart.Equal(want) {
		t.Fatalf("dayStart=%s want=%s", repo.dayStart, want)
	}
}

func TestStudyQueueOrdersDueBeforeNew(t *testing.T) {
	study := &fakeStudyRepo{found: true, prefs: DefaultLearningPreferences(), counts: model.StudyCounts{DueCount: 1, NewCount: 2}, newCards: []model.DueCard{{DisplayText: "new-a", IsNew: true}, {DisplayText: "new-b", IsNew: true}}}
	reviews := &fakeStudyReviewRepo{due: []model.DueCard{{DisplayText: "due-a"}}}
	vocab := &fakeStudyVocabRepo{}
	svc := NewStudyService(study, reviews, vocab)
	queue, err := svc.Queue(context.Background(), uuid.New(), time.Now(), 3)
	if err != nil {
		t.Fatal(err)
	}
	if len(queue.Items) != 3 || queue.Items[0].DisplayText != "due-a" || !queue.Items[1].IsNew {
		t.Fatalf("queue=%+v", queue.Items)
	}
	if vocab.listCalls != 0 {
		t.Fatalf("study queue loaded recent vocabulary %d times", vocab.listCalls)
	}
}
