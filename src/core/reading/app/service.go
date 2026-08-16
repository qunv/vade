package app

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"

	"vade.dev/core/reading/model"
	"vade.dev/core/reading/provider"
)

var (
	ErrInvalidRequest    = errors.New("invalid reading request")
	ErrSourceUnavailable = errors.New("reading source unavailable")
)

const (
	DefaultMaxArticles = 24
	MaxArticlesLimit   = 60
)

type Config struct {
	CacheTTL    time.Duration
	MaxArticles int
}

type readingRefresh struct {
	done             chan struct{}
	items            []model.RawArticle
	fetched          time.Time
	stale            bool
	retryAfterCancel bool
	err              error
}

type Service struct {
	provider provider.Provider
	config   Config
	mu       sync.Mutex
	cache    []model.RawArticle
	fetched  time.Time
	refresh  *readingRefresh
}

func NewService(feed provider.Provider, cfg Config) *Service {
	if cfg.CacheTTL <= 0 {
		cfg.CacheTTL = 15 * time.Minute
	}
	if cfg.MaxArticles <= 0 || cfg.MaxArticles > MaxArticlesLimit {
		cfg.MaxArticles = DefaultMaxArticles
	}
	return &Service{provider: feed, config: cfg}
}

func (s *Service) Today(ctx context.Context, timezone string, now time.Time) (model.DailyDigest, error) {
	if s == nil || s.provider == nil {
		return model.DailyDigest{}, ErrSourceUnavailable
	}
	timezone = strings.TrimSpace(timezone)
	if timezone == "" || len(timezone) > 80 {
		return model.DailyDigest{}, ErrInvalidRequest
	}
	location, err := time.LoadLocation(timezone)
	if err != nil {
		return model.DailyDigest{}, ErrInvalidRequest
	}
	if now.IsZero() {
		now = time.Now().UTC()
	} else {
		now = now.UTC()
	}
	raw, fetchedAt, stale, err := s.load(ctx, now)
	if err != nil {
		return model.DailyDigest{}, err
	}
	localDate := now.In(location).Format("2006-01-02")
	articles := make([]model.Article, 0, len(raw))
	seen := map[string]struct{}{}
	for _, item := range raw {
		if item.PublishedAt.IsZero() || item.PublishedAt.In(location).Format("2006-01-02") != localDate {
			continue
		}
		url := strings.TrimSpace(item.URL)
		if url == "" {
			continue
		}
		if _, exists := seen[url]; exists {
			continue
		}
		seen[url] = struct{}{}
		article := enrichArticle(item, s.provider.Name(), now)
		articles = append(articles, article)
	}
	sort.SliceStable(articles, func(i, j int) bool {
		left := articles[i].EnglishScore*6 + articles[i].NewsScore*4
		right := articles[j].EnglishScore*6 + articles[j].NewsScore*4
		if left == right {
			return articles[i].PublishedAt.After(articles[j].PublishedAt)
		}
		return left > right
	})
	if len(articles) > s.config.MaxArticles {
		articles = articles[:s.config.MaxArticles]
	}
	for i := range articles {
		if i < 3 {
			articles[i].RecommendedRank = i + 1
		}
	}
	return model.DailyDigest{
		Date: localDate, Timezone: timezone, Publisher: s.provider.Name(), GeneratedAt: now,
		FetchedAt: fetchedAt, Stale: stale, Articles: articles,
	}, nil
}

func (s *Service) load(ctx context.Context, now time.Time) ([]model.RawArticle, time.Time, bool, error) {
	s.mu.Lock()
	if len(s.cache) > 0 && now.Sub(s.fetched) < s.config.CacheTTL {
		items, fetched := cloneRawArticles(s.cache), s.fetched
		s.mu.Unlock()
		return items, fetched, false, nil
	}
	if refresh := s.refresh; refresh != nil {
		if len(s.cache) > 0 {
			items, fetched := cloneRawArticles(s.cache), s.fetched
			s.mu.Unlock()
			return items, fetched, true, nil
		}
		s.mu.Unlock()
		select {
		case <-refresh.done:
			if refresh.retryAfterCancel && ctx.Err() == nil {
				return s.load(ctx, now)
			}
			if refresh.err != nil {
				return nil, time.Time{}, false, refresh.err
			}
			return cloneRawArticles(refresh.items), refresh.fetched, refresh.stale, nil
		case <-ctx.Done():
			return nil, time.Time{}, false, ErrSourceUnavailable
		}
	}

	refresh := &readingRefresh{done: make(chan struct{})}
	s.refresh = refresh
	s.mu.Unlock()

	items, fetchErr := s.provider.Fetch(ctx)

	s.mu.Lock()
	if fetchErr == nil {
		s.cache = cloneRawArticles(items)
		s.fetched = now
		refresh.items = cloneRawArticles(s.cache)
		refresh.fetched = s.fetched
	} else if len(s.cache) > 0 {
		refresh.items = cloneRawArticles(s.cache)
		refresh.fetched = s.fetched
		refresh.stale = true
	} else {
		refresh.retryAfterCancel = errors.Is(fetchErr, context.Canceled) || errors.Is(fetchErr, context.DeadlineExceeded)
		refresh.err = ErrSourceUnavailable
	}
	s.refresh = nil
	close(refresh.done)
	resultItems := cloneRawArticles(refresh.items)
	resultFetched, resultStale, resultErr := refresh.fetched, refresh.stale, refresh.err
	s.mu.Unlock()

	if resultErr != nil {
		return nil, time.Time{}, false, resultErr
	}
	return resultItems, resultFetched, resultStale, nil
}

func cloneRawArticles(items []model.RawArticle) []model.RawArticle {
	return append([]model.RawArticle(nil), items...)
}

func enrichArticle(raw model.RawArticle, publisher string, now time.Time) model.Article {
	text := strings.TrimSpace(raw.Title + ". " + raw.Summary)
	expressions := recommendExpressions(text)
	difficulty := estimateDifficulty(text)
	return model.Article{
		ID: articleID(raw.URL), Publisher: publisher, Title: strings.TrimSpace(raw.Title), URL: strings.TrimSpace(raw.URL),
		Summary: strings.TrimSpace(raw.Summary), Author: strings.TrimSpace(raw.Author), PublishedAt: raw.PublishedAt.UTC(),
		Topic: classifyTopic(text), EnglishScore: scoreEnglish(text, len(expressions)), NewsScore: scoreNews(text, raw.PublishedAt, now),
		Difficulty: difficulty, ReadingMinutes: estimateReadingMinutes(text, difficulty), Expressions: expressions,
	}
}

func articleID(url string) string {
	sum := sha256.Sum256([]byte(strings.TrimSpace(url)))
	return hex.EncodeToString(sum[:8])
}

var wordPattern = regexp.MustCompile(`[A-Za-z][A-Za-z'-]*`)

func scoreEnglish(text string, expressionCount int) int {
	words := wordPattern.FindAllString(text, -1)
	if len(words) == 0 {
		return 5
	}
	score := 6
	if len(words) >= 22 {
		score++
	}
	if len(words) >= 42 {
		score++
	}
	if expressionCount >= 3 {
		score++
	}
	lower := strings.ToLower(text)
	for _, marker := range []string{" why ", " how ", " despite ", " amid ", " as ", " while ", " could ", " may ", " outlook", " pressure", " concerns"} {
		if strings.Contains(" "+lower, marker) {
			score++
			break
		}
	}
	if estimateDifficulty(text) == "C1" && score > 6 {
		score--
	}
	return clamp(score, 5, 10)
}

func scoreNews(text string, publishedAt, now time.Time) int {
	score := 7
	age := now.Sub(publishedAt.UTC())
	if age >= 0 && age <= 4*time.Hour {
		score++
	}
	lower := strings.ToLower(text)
	for _, marker := range []string{"artificial intelligence", " ai ", "economy", "inflation", "jobs", "interest rate", "federal reserve", "earnings", "tariff", "antitrust", "market", "policy"} {
		if strings.Contains(" "+lower+" ", marker) {
			score++
			break
		}
	}
	if len(wordPattern.FindAllString(text, -1)) >= 35 {
		score++
	}
	return clamp(score, 6, 10)
}

func estimateDifficulty(text string) string {
	words := wordPattern.FindAllString(text, -1)
	if len(words) == 0 {
		return "B2"
	}
	long := 0
	totalLetters := 0
	for _, word := range words {
		letters := len([]rune(word))
		totalLetters += letters
		if letters >= 9 {
			long++
		}
	}
	avg := float64(totalLetters) / float64(len(words))
	ratio := float64(long) / float64(len(words))
	lower := strings.ToLower(text)
	jargon := 0
	for _, term := range []string{"regulatory", "antitrust", "geopolitical", "macroeconomic", "monetary", "fiscal", "shareholder", "capitalization", "legislation", "jurisdiction"} {
		if strings.Contains(lower, term) {
			jargon++
		}
	}
	if avg >= 5.9 || ratio >= 0.22 || jargon >= 2 {
		return "C1"
	}
	if avg >= 5.2 || ratio >= 0.14 || jargon == 1 {
		return "B2–C1"
	}
	return "B2"
}

func estimateReadingMinutes(text, difficulty string) int {
	minutes := 4
	words := len(wordPattern.FindAllString(text, -1))
	if words >= 45 {
		minutes++
	}
	if difficulty == "B2–C1" {
		minutes++
	} else if difficulty == "C1" {
		minutes += 2
	}
	return clamp(minutes, 4, 7)
}

func classifyTopic(text string) string {
	lower := " " + strings.ToLower(text) + " "
	topics := []struct {
		name     string
		keywords []string
	}{
		{"Technology", []string{" artificial intelligence ", " ai ", " tech", "software", "software-defined", " chip", "nvidia", "openai", "robot", "cyber", "semiconductor", "tesla", "rivian", "autonomy", "autonomous", "self-driving", "hands-free driving", "driving system"}},
		{"Markets", []string{" stock", "market", "investor", "shares", "wall street", " bond", "yield", "crypto", "bitcoin", "nasdaq", "s&p"}},
		{"Economy", []string{"economy", "inflation", "unemployment", "jobs", "gdp", "recession", "labor market", "interest rate", "federal reserve", "tariff"}},
		{"World", []string{"china", "russia", "europe", "india", "japan", "ukraine", "government", "election", "geopolit", "foreign policy"}},
		{"Work & Life", []string{"career", "workplace", "employee", "leadership", "personal finance", "retirement", "health", "travel", "salary"}},
		{"Business", []string{"business", "company", "ceo", "earnings", "revenue", "profit", "sales", "deal", "merger", "acquisition", "retail", "bank"}},
	}
	bestName, bestScore := "Business", 0
	for _, topic := range topics {
		score := 0
		for _, keyword := range topic.keywords {
			if strings.Contains(lower, keyword) {
				score++
			}
		}
		if score > bestScore {
			bestName, bestScore = topic.name, score
		}
	}
	return bestName
}

type usefulExpression struct {
	text string
	cefr string
}

var usefulExpressions = []usefulExpression{
	{"under pressure", "B2"}, {"raise concerns", "B2"}, {"fuel concerns", "C1"}, {"come under scrutiny", "C1"},
	{"pave the way", "C1"}, {"take a toll", "C1"}, {"at stake", "B2"}, {"on track", "B2"}, {"weigh on", "C1"},
	{"face headwinds", "C1"}, {"rule out", "B2"}, {"step up", "B2"}, {"crack down", "C1"}, {"roll out", "B2"},
	{"ramp up", "B2"}, {"wind down", "B2"}, {"scale back", "B2"}, {"double down", "C1"}, {"fall short", "B2"},
	{"take effect", "B2"}, {"strike a balance", "C1"}, {"take a pay cut", "B2"}, {"feel the squeeze", "C1"},
	{"defy expectations", "C1"}, {"defy the skeptics", "C1"}, {"under strain", "C1"}, {"put to the test", "B2"},
	{"catch up to", "B2"}, {"compete with", "B2"}, {"safety guardrails", "B2"}, {"hands-free driving", "B2"},
	{"software-defined cars", "C1"}, {"soaring demand", "B2"}, {"ai infrastructure", "C1"},
}

var usefulExpressionPatterns = []struct {
	pattern *regexp.Regexp
	text    string
	cefr    string
}{
	{regexp.MustCompile(`\brebuff(?:s|ed|ing)?\b[^.!?]{0,36}\bclaim\b`), "rebuff a claim", "B2"},
	{regexp.MustCompile(`\brais(?:e|es|ed|ing)\b[^.!?]{0,30}\bred flag\b`), "raise a red flag", "B2–C1"},
	{regexp.MustCompile(`\bmove(?:s|d|ing)? to clarify\b`), "move to clarify", "B2"},
}

var usefulWords = map[string]string{
	"outlook": "B2", "headwinds": "C1", "scrutiny": "C1", "uncertainty": "B2", "resilience": "C1", "layoffs": "B2", "rebuff": "B2",
	"downturn": "C1", "regulatory": "C1", "antitrust": "C1", "rebound": "B2", "plunge": "B2", "surge": "B2",
	"spur": "C1", "levy": "C1", "volatile": "C1", "volatility": "C1", "dwindling": "C1", "widening": "B2",
	"amid": "C1", "despite": "B2", "boost": "B2", "slump": "C1", "stake": "B2", "backlash": "C1", "oversight": "C1",
}

func recommendExpressions(text string) []model.Expression {
	lower := strings.ToLower(text)
	out := make([]model.Expression, 0, 8)
	seen := map[string]struct{}{}
	appendExpression := func(value, kind, level string) {
		value = strings.TrimSpace(strings.ToLower(value))
		if value == "" || len(out) >= 8 {
			return
		}
		if _, exists := seen[value]; exists {
			return
		}
		seen[value] = struct{}{}
		out = append(out, model.Expression{ID: expressionID(value), Text: value, Kind: kind, CEFRLevel: level})
	}
	for _, candidate := range usefulExpressions {
		if strings.Contains(lower, candidate.text) {
			appendExpression(candidate.text, "COLLOCATION", candidate.cefr)
		}
	}
	for _, candidate := range usefulExpressionPatterns {
		if candidate.pattern.MatchString(lower) {
			appendExpression(candidate.text, "COLLOCATION", candidate.cefr)
		}
	}
	for _, word := range wordPattern.FindAllString(lower, -1) {
		value, level, ok := usefulWord(word)
		if ok {
			appendExpression(value, "WORD", level)
		}
	}
	return out
}

func usefulWord(word string) (string, string, bool) {
	word = strings.Trim(strings.ToLower(word), "'-")
	if level, ok := usefulWords[word]; ok {
		return word, level, true
	}
	for _, suffix := range []string{"ing", "ed", "es", "s"} {
		if !strings.HasSuffix(word, suffix) || len(word)-len(suffix) < 4 {
			continue
		}
		base := strings.TrimSuffix(word, suffix)
		if level, ok := usefulWords[base]; ok {
			return base, level, true
		}
	}
	return "", "", false
}

func expressionID(value string) string {
	sum := sha256.Sum256([]byte(value))
	return hex.EncodeToString(sum[:6])
}

func clamp(value, minValue, maxValue int) int {
	if value < minValue {
		return minValue
	}
	if value > maxValue {
		return maxValue
	}
	return value
}
