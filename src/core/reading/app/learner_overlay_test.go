package app

import (
	"context"
	"errors"
	"reflect"
	"sort"
	"testing"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/reading/model"
	"vade.dev/core/reading/provider"
)

type learnerReaderFake struct {
	calls               int
	userID              uuid.UUID
	sourceLanguage      string
	translationLanguage string
	terms               []string
	states              map[string]provider.LearnerExpressionState
	err                 error
}

func (f *learnerReaderFake) LookupExpressionStates(_ context.Context, userID uuid.UUID, sourceLanguage, translationLanguage string, terms []string) (map[string]provider.LearnerExpressionState, error) {
	f.calls++
	f.userID = userID
	f.sourceLanguage = sourceLanguage
	f.translationLanguage = translationLanguage
	f.terms = append([]string(nil), terms...)
	if f.err != nil {
		return nil, f.err
	}
	out := make(map[string]provider.LearnerExpressionState, len(f.states))
	for key, value := range f.states {
		out[key] = value
	}
	return out, nil
}

func learnerDigestFixture() model.DailyDigest {
	return model.DailyDigest{
		Articles: []model.Article{
			{ID: "a", Expressions: []model.Expression{{Text: " Under   Pressure ", Kind: "COLLOCATION", CEFRLevel: "B2"}, {Text: "strong demand", Kind: "PHRASE", Dynamic: true}}, TopicIDs: []string{"topic-a"}},
			{ID: "b", Expressions: []model.Expression{{Text: "Strong Demand", Kind: "PHRASE", Dynamic: true}, {Text: "ramp up", Kind: "PHRASAL_VERB", CEFRLevel: "B2"}}, TopicIDs: []string{"topic-a"}},
		},
		Topics: []model.Topic{{ID: "topic-a", ArticleIDs: []string{"a", "b"}, Expressions: []model.Expression{{Text: "strong demand", Kind: "PHRASE", Dynamic: true}, {Text: "under pressure", Kind: "COLLOCATION", CEFRLevel: "B2"}}}},
	}
}

func TestLearnerOverlayUsesOneExactBulkLookupAndAnnotatesSaveVsLearn(t *testing.T) {
	userID := uuid.New()
	savedNotIntroduced := uuid.New()
	learningID := uuid.New()
	reader := &learnerReaderFake{states: map[string]provider.LearnerExpressionState{
		"under pressure": {UserVocabularyID: savedNotIntroduced, ScheduleState: "NEW", Introduced: false},
		"ramp up":        {UserVocabularyID: learningID, ScheduleState: "REVIEW", Introduced: true},
	}}
	overlay := newLearnerOverlay(reader)
	original := learnerDigestFixture()
	out, err := overlay.Apply(context.Background(), original, LearnerContext{UserID: userID, SourceLanguage: " EN ", TranslationLanguage: "VI"})
	if err != nil {
		t.Fatal(err)
	}
	if reader.calls != 1 || reader.userID != userID || reader.sourceLanguage != "en" || reader.translationLanguage != "vi" {
		t.Fatalf("lookup calls=%d user=%s pair=%s/%s", reader.calls, reader.userID, reader.sourceLanguage, reader.translationLanguage)
	}
	wantTerms := []string{"ramp up", "strong demand", "under pressure"}
	if !reflect.DeepEqual(reader.terms, wantTerms) {
		t.Fatalf("lookup terms=%v want=%v", reader.terms, wantTerms)
	}
	underPressure := findExpression(out.Articles[0].Expressions, "under pressure")
	if underPressure.Saved == nil || !*underPressure.Saved || underPressure.NewToYou == nil || *underPressure.NewToYou || underPressure.Introduced == nil || *underPressure.Introduced || underPressure.LearningState != "SAVED" || underPressure.UserVocabularyID != savedNotIntroduced.String() {
		t.Fatalf("saved-but-not-learning state=%+v", underPressure)
	}
	strongDemand := findExpression(out.Articles[0].Expressions, "strong demand")
	if strongDemand.Saved == nil || *strongDemand.Saved || strongDemand.NewToYou == nil || !*strongDemand.NewToYou || strongDemand.LearningState != "UNSAVED" || strongDemand.Introduced == nil || *strongDemand.Introduced {
		t.Fatalf("unsaved state=%+v", strongDemand)
	}
	rampUp := findExpression(out.Articles[1].Expressions, "ramp up")
	if rampUp.Introduced == nil || !*rampUp.Introduced || rampUp.LearningState != "REVIEW" || rampUp.UserVocabularyID != learningID.String() {
		t.Fatalf("introduced learning state=%+v", rampUp)
	}
	if out.Topics[0].NewToYouCount == nil || *out.Topics[0].NewToYouCount != 1 {
		t.Fatalf("topic new_to_you_count=%v topic=%+v", out.Topics[0].NewToYouCount, out.Topics[0])
	}
	// Late overlay must never mutate the shared/public digest object.
	for _, expression := range original.Articles[0].Expressions {
		if expression.Saved != nil || expression.NewToYou != nil || expression.Introduced != nil || expression.LearningState != "" {
			t.Fatalf("public digest mutated: %+v", original)
		}
	}
}

func TestLearnerOverlayCountsTopicNoveltyFromMemberArticlesWhenTopicExpressionsAbsent(t *testing.T) {
	reader := &learnerReaderFake{states: map[string]provider.LearnerExpressionState{"under pressure": {UserVocabularyID: uuid.New()}}}
	digest := learnerDigestFixture()
	digest.Topics[0].Expressions = nil
	overlaid, err := newLearnerOverlay(reader).Apply(context.Background(), digest, LearnerContext{UserID: uuid.New(), SourceLanguage: "en", TranslationLanguage: "vi"})
	if err != nil {
		t.Fatal(err)
	}
	if overlaid.Topics[0].NewToYouCount == nil || *overlaid.Topics[0].NewToYouCount != 2 {
		t.Fatalf("topic fallback novelty=%v", overlaid.Topics[0].NewToYouCount)
	}
}

func TestTodayForLearnerOverlayFailureFailsOpenAndNeverChangesSharedDigest(t *testing.T) {
	now := time.Date(2026, 8, 16, 8, 0, 0, 0, time.UTC)
	source := &multiSourceFake{
		descriptor: model.SourceDescriptor{ID: "wire", Type: "rss", Publisher: "Wire"},
		items:      []model.RawArticle{{SourceArticleID: "1", Title: "Margins remain under pressure", Summary: "Factories ramp up production as demand improves.", CanonicalURL: "https://wire.example/a", PublishedAt: now.Add(-time.Hour)}},
	}
	reader := &learnerReaderFake{err: errors.New("database unavailable")}
	service := NewServiceWithDependencies([]SourceConfig{{Source: source}}, nil, reader, Config{MaxArticles: 10})
	publicDigest, err := service.Today(context.Background(), "UTC", now)
	if err != nil {
		t.Fatal(err)
	}
	learnerDigest, err := service.TodayForLearner(context.Background(), "UTC", now, LearnerContext{UserID: uuid.New(), SourceLanguage: "en", TranslationLanguage: "vi"})
	if err != nil {
		t.Fatalf("overlay failure escaped public Reading: %v", err)
	}
	if !reflect.DeepEqual(publicDigest, learnerDigest) {
		t.Fatalf("fail-open digest changed:\npublic=%+v\nlearner=%+v", publicDigest, learnerDigest)
	}
	stats := service.Stats()
	if stats.Learner == nil || stats.Learner.Attempts != 1 || stats.Learner.Failures != 1 {
		t.Fatalf("learner stats=%+v", stats.Learner)
	}
}

func TestLearnerOverlayNormalizationMatchesVocabularyIdentity(t *testing.T) {
	cases := map[string]string{
		"  Resilient  ":        "resilient",
		"Hello\t\nWorld":       "hello world",
		"  multiple   spaces ": "multiple spaces",
	}
	for input, want := range cases {
		if got := normalizeLearnerTerm(input); got != want {
			t.Fatalf("normalizeLearnerTerm(%q)=%q want=%q", input, got, want)
		}
	}
}

func TestLearnerOverlayTermsAreDeterministicAndDeduplicated(t *testing.T) {
	terms, err := learnerOverlayTerms(learnerDigestFixture())
	if err != nil {
		t.Fatal(err)
	}
	if !sort.StringsAreSorted(terms) || !reflect.DeepEqual(terms, []string{"ramp up", "strong demand", "under pressure"}) {
		t.Fatalf("terms=%v", terms)
	}
}
