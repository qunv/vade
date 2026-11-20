package app

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"regexp"
	"sort"
	"strings"
	"time"

	"vade.dev/core/reading/model"
	"vade.dev/core/reading/provider"
)

var (
	ErrInvalidRequest    = errors.New("invalid reading request")
	ErrSourceUnavailable = errors.New("reading source unavailable")
)

const (
	DefaultMaxArticles     = 24
	MaxArticlesLimit       = 60
	recentFallbackLookback = 24 * time.Hour
)

type Config struct {
	CacheTTL     time.Duration
	MaxArticles  int
	Semantic     SemanticConfig
	TopicRanking TopicRankingConfig
	Expressions  ExpressionConfig
	Memory       MemoryConfig
}

type Service struct {
	aggregator  *SourceAggregator
	events      *EventEngine
	topics      *TopicEngine
	expressions *ExpressionEngine
	memory      *MemoryEngine
	learner     *LearnerOverlay
	lexical     *LexicalOverlay
	config      Config
}

// NewService preserves the single-source construction path while Reading
// internally operates on a source-neutral source set.
func NewService(feed provider.Source, cfg Config) *Service {
	return NewServiceWithSourcesAndEmbedder([]SourceConfig{{Source: feed, CacheTTL: cfg.CacheTTL}}, nil, cfg)
}

func NewServiceWithSources(sources []SourceConfig, cfg Config) *Service {
	return NewServiceWithSourcesAndEmbedder(sources, nil, cfg)
}

func NewServiceWithSourcesAndEmbedder(sources []SourceConfig, embedder provider.Embedder, cfg Config) *Service {
	return NewServiceWithDependencies(sources, embedder, nil, cfg)
}

func NewServiceWithDependencies(sources []SourceConfig, embedder provider.Embedder, learner provider.LearnerVocabularyReader, cfg Config) *Service {
	return NewServiceWithAllDependencies(sources, embedder, learner, nil, cfg)
}

func NewServiceWithAllDependencies(sources []SourceConfig, embedder provider.Embedder, learner provider.LearnerVocabularyReader, memory provider.TopicMemoryRepository, cfg Config) *Service {
	return NewServiceWithRuntimeDependencies(sources, embedder, learner, memory, nil, cfg)
}

func NewServiceWithRuntimeDependencies(sources []SourceConfig, embedder provider.Embedder, learner provider.LearnerVocabularyReader, memory provider.TopicMemoryRepository, lexicon provider.SharedLexicon, cfg Config) *Service {
	if cfg.CacheTTL <= 0 {
		cfg.CacheTTL = 15 * time.Minute
	}
	if cfg.MaxArticles <= 0 || cfg.MaxArticles > MaxArticlesLimit {
		cfg.MaxArticles = DefaultMaxArticles
	}
	for i := range sources {
		if sources[i].CacheTTL <= 0 {
			sources[i].CacheTTL = cfg.CacheTTL
		}
	}
	events := newEventEngine(embedder, cfg.Semantic)
	return &Service{
		aggregator: newSourceAggregator(sources), events: events, topics: newTopicEngine(events, cfg.Semantic, cfg.TopicRanking),
		expressions: newExpressionEngine(events, cfg.Expressions), memory: newMemoryEngine(memory, cfg.Memory), learner: newLearnerOverlay(learner), lexical: newLexicalOverlay(lexicon), config: cfg,
	}
}

func (s *Service) Today(ctx context.Context, timezone string, now time.Time) (model.DailyDigest, error) {
	if s == nil || s.aggregator == nil {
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
	loaded, err := s.aggregator.load(ctx, now)
	if err != nil {
		return model.DailyDigest{}, err
	}
	localDate := now.In(location).Format("2006-01-02")
	selectedItems, recentFallback := selectReadingItems(loaded.items, location, now)
	articles := make([]model.Article, 0, len(selectedItems))
	seen := map[string]struct{}{}
	for _, item := range selectedItems {
		url := strings.TrimSpace(item.CanonicalURL)
		if url == "" {
			continue
		}
		if _, exists := seen[url]; exists {
			continue
		}
		seen[url] = struct{}{}
		capabilities := s.aggregator.sourceCapabilities(item.SourceID)
		article := enrichArticle(item, now, capabilities, s.config.Expressions.Lexicon)
		articles = append(articles, article)
	}
	sort.SliceStable(articles, func(i, j int) bool {
		left := readingArticleSortScore(articles[i], now)
		right := readingArticleSortScore(articles[j], now)
		if left != right {
			return left > right
		}
		return articles[i].PublishedAt.After(articles[j].PublishedAt)
	})
	if len(articles) > s.config.MaxArticles {
		articles = articles[:s.config.MaxArticles]
	}
	for i := range articles {
		if i < 3 {
			articles[i].RecommendedRank = i + 1
		}
	}
	analysisArticles := make([]model.Article, 0, len(articles))
	for _, article := range articles {
		if !articleHasCapability(article, SourceCapabilityLocalLearning) {
			continue
		}
		if s.config.Semantic.Enabled && !articleHasCapability(article, SourceCapabilityExternalSemantic) {
			// Keep local-only learning metadata on the article, but never pass its
			// publisher text to an external semantic provider.
			continue
		}
		analysisArticles = append(analysisArticles, article)
	}
	events := []model.Event(nil)
	topics := []model.Topic(nil)
	if len(analysisArticles) > 0 {
		if s.events != nil {
			analysisArticles, events = s.events.Build(ctx, analysisArticles)
		}
		if s.topics != nil {
			analysisArticles, events, topics = s.topics.Build(ctx, analysisArticles, events, now)
		}
		if s.expressions != nil {
			analysisArticles, topics = s.expressions.Build(ctx, analysisArticles, events, topics)
		}
		if s.memory != nil {
			analysisArticles, events, topics = s.memory.Build(ctx, localDate, analysisArticles, events, topics)
		}
		articles = mergeAnalyzedArticles(articles, analysisArticles)
	}
	publisher := "Multiple sources"
	if len(loaded.statuses) == 1 {
		publisher = loaded.statuses[0].Publisher
	}
	return model.DailyDigest{
		Date: localDate, Timezone: timezone, Publisher: publisher, GeneratedAt: now,
		FetchedAt: loaded.fetchedAt, Stale: loaded.stale, RecentFallback: recentFallback,
		Sources: loaded.statuses, Events: events, Topics: topics, Articles: articles,
	}, nil
}

func selectReadingItems(items []model.RawArticle, location *time.Location, now time.Time) ([]model.RawArticle, bool) {
	if location == nil {
		location = time.UTC
	}
	localDate := now.In(location).Format("2006-01-02")
	today := make([]model.RawArticle, 0, len(items))
	for _, item := range items {
		if item.PublishedAt.IsZero() || item.PublishedAt.After(now) {
			continue
		}
		if item.PublishedAt.In(location).Format("2006-01-02") == localDate {
			today = append(today, item)
		}
	}
	if len(today) > 0 {
		return today, false
	}

	cutoff := now.Add(-recentFallbackLookback)
	recent := make([]model.RawArticle, 0, len(items))
	for _, item := range items {
		if item.PublishedAt.IsZero() || item.PublishedAt.After(now) || item.PublishedAt.Before(cutoff) {
			continue
		}
		recent = append(recent, item)
	}
	return recent, len(recent) > 0
}

func (s *Service) TodayForLearner(ctx context.Context, timezone string, now time.Time, learner LearnerContext) (model.DailyDigest, error) {
	digest, err := s.Today(ctx, timezone, now)
	if err != nil {
		return model.DailyDigest{}, err
	}
	out := digest
	if s != nil && s.lexical != nil {
		enriched, _ := s.lexical.Apply(ctx, out, learner)
		// Lexical materialization runs before learner state so saved/new counts only
		// describe expressions that have a usable shared meaning in this response.
		// Its failure may remove suggestions, but must never remove the article.
		out = enriched
	}
	if s != nil && s.learner != nil {
		if overlaid, overlayErr := s.learner.Apply(ctx, out, learner); overlayErr == nil {
			out = overlaid
		}
		// Learner data is a late overlay. It must never make the public Reading
		// digest unavailable or contaminate any shared semantic/cache result.
	}
	return out, nil
}

func cloneRawArticles(items []model.RawArticle) []model.RawArticle {
	out := append([]model.RawArticle(nil), items...)
	for i := range out {
		out[i].Categories = append([]string(nil), out[i].Categories...)
	}
	return out
}

func enrichArticle(raw model.RawArticle, now time.Time, capabilities SourceCapabilities, lexicon provider.ExpressionLexicon) model.Article {
	article := model.Article{
		ID: articleID(raw.CanonicalURL), SourceID: raw.SourceID, SourceArticleID: strings.TrimSpace(raw.SourceArticleID),
		Publisher: strings.TrimSpace(raw.Publisher), Language: strings.TrimSpace(raw.Language), Title: strings.TrimSpace(raw.Title), URL: strings.TrimSpace(raw.CanonicalURL),
		Author: strings.TrimSpace(raw.Author), PublishedAt: raw.PublishedAt.UTC(), Capabilities: capabilities.Labels(), Expressions: []model.Expression{},
	}
	if capabilities.DisplayExcerpt {
		article.Summary = strings.TrimSpace(raw.Summary)
	}
	if !capabilities.LocalLearning {
		return article
	}
	text := strings.TrimSpace(raw.Title + ". " + raw.Summary)
	trustedExpressions := recommendExpressions(text)
	expressions := fillLocalExpressionSuggestions(raw.Title, raw.Summary, trustedExpressions, 3, lexicon)
	difficulty := estimateDifficulty(text)
	topics := articleTopics(raw.Categories, raw.Title, raw.Summary)
	if len(topics) > 0 {
		article.Topic = topics[0]
		article.Topics = topics
	}
	article.EnglishScore = scoreEnglish(text, len(trustedExpressions))
	article.NewsScore = scoreNews(text, raw.PublishedAt, now)
	article.Difficulty = difficulty
	article.ReadingMinutes = estimateReadingMinutes(text, difficulty)
	article.Expressions = expressions
	return article
}

func articleHasCapability(article model.Article, capability string) bool {
	for _, value := range article.Capabilities {
		if value == capability {
			return true
		}
	}
	return false
}

func readingArticleSortScore(article model.Article, now time.Time) int {
	if articleHasCapability(article, SourceCapabilityLocalLearning) {
		return article.EnglishScore*6 + article.NewsScore*4
	}
	// Reader-only sources are ranked from publication metadata only. This keeps
	// fresh publisher stories visible without deriving a learning/news score
	// from their text.
	score := 70
	age := now.Sub(article.PublishedAt)
	switch {
	case age >= 0 && age <= 2*time.Hour:
		score += 8
	case age >= 0 && age <= 6*time.Hour:
		score += 5
	case age >= 0 && age <= 12*time.Hour:
		score += 2
	}
	return score
}

func mergeAnalyzedArticles(all, analyzed []model.Article) []model.Article {
	byID := make(map[string]model.Article, len(analyzed))
	for _, article := range analyzed {
		byID[article.ID] = article
	}
	out := cloneArticles(all)
	for i := range out {
		if article, ok := byID[out[i].ID]; ok {
			out[i] = article
		}
	}
	return out
}

func (s *Service) Stats() StatsSnapshot {
	if s == nil || s.aggregator == nil {
		return StatsSnapshot{}
	}
	stats := s.aggregator.statsSnapshot()
	if s.events != nil {
		semantic := s.events.Stats()
		stats.Semantic = &semantic
	}
	if s.topics != nil {
		topics := s.topics.Stats()
		stats.Topics = &topics
	}
	if s.expressions != nil {
		expressions := s.expressions.Stats()
		stats.Expressions = &expressions
	}
	if s.memory != nil {
		memory := s.memory.Stats()
		stats.Memory = &memory
	}
	if s.learner != nil {
		learner := s.learner.Stats()
		stats.Learner = &learner
	}
	return stats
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

func articleTopics(categories []string, title, summary string) []string {
	out := make([]string, 0, len(categories))
	seen := make(map[string]struct{}, len(categories))
	for _, category := range categories {
		topic := strings.TrimSpace(category)
		if topic == "" || strings.EqualFold(topic, "Latest") {
			continue
		}
		key := strings.ToLower(topic)
		if _, exists := seen[key]; exists {
			continue
		}
		seen[key] = struct{}{}
		out = append(out, topic)
	}
	if len(out) > 0 {
		return out
	}
	if topic := deriveLocalTopicLabel(title, summary); topic != "" {
		return []string{topic}
	}
	return nil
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
