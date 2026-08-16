package app

import (
	"context"
	"errors"
	"sort"
	"strings"
	"sync/atomic"
	"time"
	"unicode"

	"github.com/google/uuid"
	"vade.dev/core/reading/model"
	"vade.dev/core/reading/provider"
)

const (
	maxLearnerOverlayTerms       = 4096
	defaultLearnerOverlayTimeout = 2 * time.Second
)

var errLearnerOverlayTooLarge = errors.New("reading learner overlay term set exceeds bound")

type LearnerContext struct {
	UserID              uuid.UUID
	SourceLanguage      string
	TranslationLanguage string
}

type LearnerOverlayStats struct {
	Attempts            uint64  `json:"attempts"`
	Failures            uint64  `json:"failures"`
	TermsLookedUp       uint64  `json:"terms_looked_up"`
	FamiliarExpressions uint64  `json:"familiar_expression_count"`
	NewExpressions      uint64  `json:"new_expression_count"`
	LastLatencyMS       float64 `json:"last_latency_ms"`
}

type learnerOverlayCounters struct {
	attempts       atomic.Uint64
	failures       atomic.Uint64
	termsLookedUp  atomic.Uint64
	familiar       atomic.Uint64
	newExpressions atomic.Uint64
	latencyMicros  atomic.Uint64
}

type LearnerOverlay struct {
	reader provider.LearnerVocabularyReader
	stats  learnerOverlayCounters
}

func newLearnerOverlay(reader provider.LearnerVocabularyReader) *LearnerOverlay {
	if reader == nil {
		return nil
	}
	return &LearnerOverlay{reader: reader}
}

func (o *LearnerOverlay) Apply(ctx context.Context, digest model.DailyDigest, learner LearnerContext) (model.DailyDigest, error) {
	if o == nil || o.reader == nil {
		return cloneDigest(digest), nil
	}
	learner.SourceLanguage = normalizeLanguageCode(learner.SourceLanguage)
	learner.TranslationLanguage = normalizeLanguageCode(learner.TranslationLanguage)
	if learner.UserID == uuid.Nil || learner.SourceLanguage == "" || learner.TranslationLanguage == "" {
		return cloneDigest(digest), nil
	}
	terms, err := learnerOverlayTerms(digest)
	if err != nil {
		return cloneDigest(digest), err
	}
	if len(terms) == 0 {
		return cloneDigest(digest), nil
	}

	o.stats.attempts.Add(1)
	o.stats.termsLookedUp.Add(uint64(len(terms)))
	started := time.Now()
	lookupCtx, cancel := context.WithTimeout(ctx, defaultLearnerOverlayTimeout)
	defer cancel()
	states, err := o.reader.LookupExpressionStates(lookupCtx, learner.UserID, learner.SourceLanguage, learner.TranslationLanguage, terms)
	o.stats.latencyMicros.Store(uint64(max(time.Since(started).Microseconds(), 0)))
	if err != nil {
		o.stats.failures.Add(1)
		return cloneDigest(digest), err
	}

	out := cloneDigest(digest)
	familiar := uint64(0)
	newCount := uint64(0)
	for i := range out.Articles {
		for j := range out.Articles[i].Expressions {
			if annotateLearnerExpression(&out.Articles[i].Expressions[j], states) {
				familiar++
			} else {
				newCount++
			}
		}
	}
	articleByID := make(map[string]model.Article, len(out.Articles))
	for _, article := range out.Articles {
		articleByID[article.ID] = article
	}
	for i := range out.Topics {
		for j := range out.Topics[i].Expressions {
			annotateLearnerExpression(&out.Topics[i].Expressions[j], states)
		}
		count := countTopicNewExpressions(out.Topics[i], articleByID)
		out.Topics[i].NewToYouCount = intPtr(count)
	}
	o.stats.familiar.Add(familiar)
	o.stats.newExpressions.Add(newCount)
	return out, nil
}

func (o *LearnerOverlay) Stats() LearnerOverlayStats {
	if o == nil {
		return LearnerOverlayStats{}
	}
	return LearnerOverlayStats{
		Attempts: o.stats.attempts.Load(), Failures: o.stats.failures.Load(), TermsLookedUp: o.stats.termsLookedUp.Load(),
		FamiliarExpressions: o.stats.familiar.Load(), NewExpressions: o.stats.newExpressions.Load(),
		LastLatencyMS: float64(o.stats.latencyMicros.Load()) / 1000,
	}
}

func learnerOverlayTerms(digest model.DailyDigest) ([]string, error) {
	seen := map[string]struct{}{}
	add := func(expressions []model.Expression) {
		for _, expression := range expressions {
			term := normalizeLearnerTerm(expression.Text)
			if term != "" {
				seen[term] = struct{}{}
			}
		}
	}
	for _, article := range digest.Articles {
		add(article.Expressions)
	}
	for _, topic := range digest.Topics {
		add(topic.Expressions)
	}
	if len(seen) > maxLearnerOverlayTerms {
		return nil, errLearnerOverlayTooLarge
	}
	terms := make([]string, 0, len(seen))
	for term := range seen {
		terms = append(terms, term)
	}
	sort.Strings(terms)
	return terms, nil
}

func annotateLearnerExpression(expression *model.Expression, states map[string]provider.LearnerExpressionState) bool {
	if expression == nil {
		return false
	}
	term := normalizeLearnerTerm(expression.Text)
	state, saved := states[term]
	expression.Saved = boolPtr(saved)
	expression.NewToYou = boolPtr(!saved)
	if !saved {
		expression.LearningState = "UNSAVED"
		expression.Introduced = boolPtr(false)
		expression.UserVocabularyID = ""
		return false
	}
	expression.UserVocabularyID = state.UserVocabularyID.String()
	expression.Introduced = boolPtr(state.Introduced)
	if !state.Introduced {
		expression.LearningState = "SAVED"
	} else if strings.TrimSpace(state.ScheduleState) != "" {
		expression.LearningState = strings.ToUpper(strings.TrimSpace(state.ScheduleState))
	} else {
		expression.LearningState = "LEARNING"
	}
	return true
}

func countTopicNewExpressions(topic model.Topic, articles map[string]model.Article) int {
	seen := map[string]bool{}
	if len(topic.Expressions) > 0 {
		for _, expression := range topic.Expressions {
			term := normalizeLearnerTerm(expression.Text)
			if term == "" {
				continue
			}
			seen[term] = expression.NewToYou != nil && *expression.NewToYou
		}
	} else {
		for _, articleID := range topic.ArticleIDs {
			article, ok := articles[articleID]
			if !ok {
				continue
			}
			for _, expression := range article.Expressions {
				term := normalizeLearnerTerm(expression.Text)
				if term == "" {
					continue
				}
				if _, exists := seen[term]; exists {
					continue
				}
				seen[term] = expression.NewToYou != nil && *expression.NewToYou
			}
		}
	}
	count := 0
	for _, isNew := range seen {
		if isNew {
			count++
		}
	}
	return count
}

func normalizeLearnerTerm(value string) string {
	fields := strings.FieldsFunc(strings.TrimSpace(value), unicode.IsSpace)
	return strings.ToLower(strings.Join(fields, " "))
}

func normalizeLanguageCode(value string) string {
	value = strings.ToLower(strings.TrimSpace(value))
	if len(value) < 2 || len(value) > 16 || value == "und" {
		return ""
	}
	for _, r := range value {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '-' {
			continue
		}
		return ""
	}
	return value
}

func cloneDigest(digest model.DailyDigest) model.DailyDigest {
	out := digest
	out.Sources = append([]model.SourceStatus(nil), digest.Sources...)
	out.Events = cloneEvents(digest.Events)
	out.Topics = cloneTopics(digest.Topics)
	out.Articles = cloneArticles(digest.Articles)
	return out
}

func boolPtr(value bool) *bool { return &value }
func intPtr(value int) *int    { return &value }
