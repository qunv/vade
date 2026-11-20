package app

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"math"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode"

	"vade.dev/core/reading/model"
	"vade.dev/core/reading/provider"
)

const (
	defaultExpressionMaxCandidates         = 192
	defaultExpressionMaxArticleCandidates  = 40
	defaultExpressionMaxArticleSuggestions = 8
	defaultExpressionMaxTopicSuggestions   = 12
	maxExpressionCandidateBytes            = 96
	maxExpressionTokensPerArticle          = 120
	maxExpressionSeedsPerArticle           = 320
	maxLocalDynamicFallbackAdditions       = 2
	minLocalDynamicExpressionScore         = 24
)

type ExpressionConfig struct {
	Enabled               bool
	Mode                  string
	MaxCandidates         int
	MaxArticleCandidates  int
	MaxArticleSuggestions int
	MaxTopicSuggestions   int
	// Lexicon is the offline dictionary that admits dynamic multiword
	// candidates. Without it only curated expressions are suggested.
	Lexicon provider.ExpressionLexicon
}

type ExpressionStats struct {
	Enabled             bool    `json:"enabled"`
	Mode                string  `json:"mode"`
	Builds              uint64  `json:"builds"`
	ResultCacheHits     uint64  `json:"result_cache_hits"`
	SemanticAttempts    uint64  `json:"semantic_attempts"`
	SemanticSuccesses   uint64  `json:"semantic_successes"`
	SemanticFailures    uint64  `json:"semantic_failures"`
	CandidatesGenerated uint64  `json:"candidates_generated"`
	CandidatesRanked    uint64  `json:"candidates_ranked"`
	DynamicSuggestions  uint64  `json:"dynamic_suggestions"`
	TopicSuggestions    uint64  `json:"topic_suggestions"`
	CurrentOnly         uint64  `json:"current_only"`
	DynamicOnly         uint64  `json:"dynamic_only"`
	Overlap             uint64  `json:"overlap"`
	LastLatencyMS       float64 `json:"last_latency_ms"`
}

type expressionCounters struct {
	builds              atomic.Uint64
	resultCacheHits     atomic.Uint64
	semanticAttempts    atomic.Uint64
	semanticSuccesses   atomic.Uint64
	semanticFailures    atomic.Uint64
	candidatesGenerated atomic.Uint64
	candidatesRanked    atomic.Uint64
	dynamicSuggestions  atomic.Uint64
	topicSuggestions    atomic.Uint64
	currentOnly         atomic.Uint64
	dynamicOnly         atomic.Uint64
	overlap             atomic.Uint64
	lastLatencyMicros   atomic.Uint64
}

type expressionBuildResult struct {
	articles []model.Article
	topics   []model.Topic
}

type expressionBuildInFlight struct {
	key  string
	done chan struct{}
}

type ExpressionEngine struct {
	semantic *EventEngine
	config   ExpressionConfig
	stats    expressionCounters

	mu       sync.Mutex
	cacheKey string
	cached   expressionBuildResult
	inFlight *expressionBuildInFlight
}

type expressionSeed struct {
	text       string
	kind       string
	cefr       string
	curated    bool
	properName bool
	wordCount  int
	// followedByAmount is set when some occurrence is directly followed by a
	// number or degree word ("shares up 5%", "stock up nearly"): there the
	// particle reports a change, it is not part of a phrasal verb.
	followedByAmount bool
}

type expressionCandidate struct {
	expressionSeed
	articleIDs map[string]struct{}
	eventIDs   map[string]struct{}
	sourceIDs  map[string]struct{}
}

type scoredExpression struct {
	expression model.Expression
	score      int
	key        string
}

var expressionBoundarySplitPattern = regexp.MustCompile(`[.!?;\n]+`)

var expressionStopwords = map[string]struct{}{
	"a": {}, "an": {}, "and": {}, "are": {}, "as": {}, "at": {}, "be": {}, "been": {}, "being": {}, "but": {}, "by": {},
	"for": {}, "from": {}, "had": {}, "has": {}, "have": {}, "he": {}, "her": {}, "his": {}, "in": {}, "is": {}, "it": {},
	"its": {}, "of": {}, "on": {}, "or": {}, "our": {}, "she": {}, "that": {}, "the": {}, "their": {}, "them": {}, "they": {},
	"this": {}, "those": {}, "to": {}, "was": {}, "we": {}, "were": {}, "will": {}, "with": {}, "you": {}, "your": {},
}

var expressionBoundaryStopwords = map[string]struct{}{
	"a": {}, "about": {}, "after": {}, "an": {}, "and": {}, "are": {}, "as": {}, "at": {}, "be": {}, "been": {}, "being": {},
	"before": {}, "but": {}, "by": {}, "for": {}, "from": {}, "had": {}, "has": {}, "have": {}, "he": {}, "her": {}, "his": {},
	"if": {}, "in": {}, "is": {}, "it": {}, "its": {}, "of": {}, "on": {}, "or": {}, "our": {}, "she": {}, "that": {}, "the": {},
	"their": {}, "them": {}, "they": {}, "this": {}, "those": {}, "to": {}, "was": {}, "we": {}, "were": {}, "will": {}, "with": {},
	"you": {}, "your": {},
}

// Dynamic suggestions are extracted from short RSS windows, so an auxiliary
// contraction usually means the window is a clause fragment rather than a reusable
// lexical expression. Curated expressions bypass this gate and can still opt in to
// contractions deliberately when they are pedagogically useful.
var dynamicExpressionContractionScaffolds = map[string]struct{}{
	"aren't": {}, "can't": {}, "couldn't": {}, "didn't": {}, "doesn't": {}, "don't": {}, "hadn't": {}, "hasn't": {},
	"haven't": {}, "isn't": {}, "mustn't": {}, "shouldn't": {}, "wasn't": {}, "weren't": {}, "won't": {}, "wouldn't": {},
	"i'm": {}, "you're": {}, "he's": {}, "she's": {}, "it's": {}, "we're": {}, "they're": {},
	"i've": {}, "you've": {}, "we've": {}, "they've": {}, "i'll": {}, "you'll": {}, "he'll": {}, "she'll": {}, "it'll": {},
	"we'll": {}, "they'll": {}, "i'd": {}, "you'd": {}, "he'd": {}, "she'd": {}, "we'd": {}, "they'd": {},
}

var expressionBoilerplateMarkers = []string{
	"click here", "read more", "sign up", "sign-up", "subscribe", "newsletter", "all rights reserved", "copyright", "terms of use",
	"privacy policy", "cnbc pro", "watch live", "breaking news alerts", "advertisement", "sponsored content",
}

func newExpressionEngine(semantic *EventEngine, cfg ExpressionConfig) *ExpressionEngine {
	cfg.Mode = strings.ToLower(strings.TrimSpace(cfg.Mode))
	if cfg.Mode == "" {
		cfg.Mode = "shadow"
	}
	if cfg.MaxCandidates <= 0 {
		cfg.MaxCandidates = defaultExpressionMaxCandidates
	}
	if cfg.MaxArticleCandidates <= 0 {
		cfg.MaxArticleCandidates = defaultExpressionMaxArticleCandidates
	}
	if cfg.MaxArticleSuggestions <= 0 {
		cfg.MaxArticleSuggestions = defaultExpressionMaxArticleSuggestions
	}
	if cfg.MaxTopicSuggestions <= 0 {
		cfg.MaxTopicSuggestions = defaultExpressionMaxTopicSuggestions
	}
	return &ExpressionEngine{semantic: semantic, config: cfg}
}

func (e *ExpressionEngine) Build(ctx context.Context, articles []model.Article, events []model.Event, topics []model.Topic) ([]model.Article, []model.Topic) {
	if e == nil || !e.config.Enabled || len(articles) == 0 {
		return cloneArticles(articles), cloneTopics(topics)
	}
	key := expressionSnapshotKey(articles, events, topics, e.modelVersion(), e.config)
	for {
		e.mu.Lock()
		if e.cacheKey == key {
			e.stats.resultCacheHits.Add(1)
			result := cloneExpressionBuildResult(e.cached)
			e.mu.Unlock()
			return result.articles, result.topics
		}
		if inFlight := e.inFlight; inFlight != nil && inFlight.key == key {
			done := inFlight.done
			e.mu.Unlock()
			select {
			case <-done:
				continue
			case <-ctx.Done():
				fallback := e.fallbackResult(articles, topics)
				return fallback.articles, fallback.topics
			}
		}
		inFlight := &expressionBuildInFlight{key: key, done: make(chan struct{})}
		e.inFlight = inFlight
		e.mu.Unlock()

		result := e.build(articles, events, topics)
		e.mu.Lock()
		e.cacheKey = key
		e.cached = cloneExpressionBuildResult(result)
		if e.inFlight == inFlight {
			e.inFlight = nil
		}
		close(inFlight.done)
		e.mu.Unlock()
		return result.articles, result.topics
	}
}

func (e *ExpressionEngine) build(articles []model.Article, events []model.Event, topics []model.Topic) expressionBuildResult {
	e.stats.builds.Add(1)
	started := time.Now()
	defer func() { e.stats.lastLatencyMicros.Store(uint64(max(time.Since(started).Microseconds(), 0))) }()

	candidates, articleCandidateKeys := collectExpressionCandidates(articles, e.config.MaxArticleCandidates, e.config.Lexicon)
	e.stats.candidatesGenerated.Add(uint64(len(candidates)))
	selectedKeys := selectGlobalExpressionCandidates(candidates, e.config.MaxCandidates)
	if len(selectedKeys) == 0 {
		return e.fallbackResult(articles, topics)
	}
	e.stats.semanticAttempts.Add(1)
	if e.semantic == nil || e.semantic.embedder == nil {
		e.stats.semanticFailures.Add(1)
		return e.fallbackResult(articles, topics)
	}

	articleOrder := append([]model.Article(nil), articles...)
	sort.Slice(articleOrder, func(i, j int) bool { return articleOrder[i].ID < articleOrder[j].ID })
	articleTexts := make([]string, len(articleOrder))
	for i, article := range articleOrder {
		articleTexts[i] = semanticArticleText(article)
	}
	candidateTexts := make([]string, len(selectedKeys))
	for i, key := range selectedKeys {
		candidateTexts[i] = candidates[key].text
	}
	semanticCtx, cancel := context.WithTimeout(context.Background(), e.semantic.config.Timeout)
	defer cancel()
	articleVectors, err := e.semantic.embedTexts(semanticCtx, articleTexts)
	if err != nil || len(articleVectors) != len(articleOrder) {
		e.stats.semanticFailures.Add(1)
		return e.fallbackResult(articles, topics)
	}
	candidateVectors, err := e.semantic.embedTexts(semanticCtx, candidateTexts)
	if err != nil || len(candidateVectors) != len(selectedKeys) {
		e.stats.semanticFailures.Add(1)
		return e.fallbackResult(articles, topics)
	}
	e.stats.candidatesRanked.Add(uint64(len(selectedKeys)))

	candidateVectorByKey := make(map[string][]float32, len(selectedKeys))
	for i, key := range selectedKeys {
		candidateVectorByKey[key] = candidateVectors[i]
	}
	articleVectorByID := make(map[string][]float32, len(articleOrder))
	for i, article := range articleOrder {
		articleVectorByID[article.ID] = articleVectors[i]
	}
	selectedSet := make(map[string]struct{}, len(selectedKeys))
	for _, key := range selectedKeys {
		selectedSet[key] = struct{}{}
	}

	dynamicByArticle := make(map[string][]model.Expression, len(articles))
	for _, article := range articles {
		keys := articleCandidateKeys[article.ID]
		scored := make([]scoredExpression, 0, len(keys))
		for _, key := range keys {
			if _, ok := selectedSet[key]; !ok {
				continue
			}
			candidate := candidates[key]
			score := scoreExpressionCandidate(candidate, cosineSimilarity(articleVectorByID[article.ID], candidateVectorByKey[key]))
			scored = append(scored, scoredExpression{expression: candidateExpression(candidate), score: score, key: key})
		}
		dynamicByArticle[article.ID] = topScoredExpressions(scored, e.config.MaxArticleSuggestions)
	}

	dynamicByTopic := make(map[string][]model.Expression, len(topics))
	for _, topic := range topics {
		memberVectors := make([][]float32, 0, len(topic.ArticleIDs))
		memberArticleIDs := make(map[string]struct{}, len(topic.ArticleIDs))
		for _, articleID := range topic.ArticleIDs {
			memberArticleIDs[articleID] = struct{}{}
			if vector := articleVectorByID[articleID]; len(vector) > 0 {
				memberVectors = append(memberVectors, vector)
			}
		}
		centroid := vectorCentroid(memberVectors)
		scored := make([]scoredExpression, 0, len(selectedKeys))
		for _, key := range selectedKeys {
			candidate := candidates[key]
			if !candidateOccursInArticles(candidate, memberArticleIDs) {
				continue
			}
			score := scoreExpressionCandidate(candidate, cosineSimilarity(centroid, candidateVectorByKey[key]))
			scored = append(scored, scoredExpression{expression: candidateExpression(candidate), score: score, key: key})
		}
		dynamicByTopic[topic.ID] = topScoredExpressions(scored, e.config.MaxTopicSuggestions)
	}

	e.recordExpressionComparison(articles, dynamicByArticle)
	topicSuggestionCount := 0
	for _, expressions := range dynamicByTopic {
		topicSuggestionCount += len(expressions)
	}
	e.stats.topicSuggestions.Add(uint64(topicSuggestionCount))
	e.stats.semanticSuccesses.Add(1)

	outArticles := cloneArticles(articles)
	outTopics := cloneTopics(topics)
	if e.config.Mode != "active" {
		return expressionBuildResult{articles: outArticles, topics: outTopics}
	}
	for i := range outArticles {
		if expressions := dynamicByArticle[outArticles[i].ID]; len(expressions) > 0 {
			outArticles[i].Expressions = append([]model.Expression(nil), expressions...)
		}
	}
	for i := range outTopics {
		if expressions := dynamicByTopic[outTopics[i].ID]; len(expressions) > 0 {
			outTopics[i].Expressions = append([]model.Expression(nil), expressions...)
			outTopics[i].ExpressionCount = len(expressions)
		}
	}
	return expressionBuildResult{articles: outArticles, topics: outTopics}
}

func (e *ExpressionEngine) fallbackResult(articles []model.Article, topics []model.Topic) expressionBuildResult {
	outArticles := cloneArticles(articles)
	outTopics := cloneTopics(topics)
	if e != nil && e.config.Mode == "active" {
		applyCurrentTopicExpressions(outArticles, outTopics, e.config.MaxTopicSuggestions)
	}
	return expressionBuildResult{articles: outArticles, topics: outTopics}
}

func (e *ExpressionEngine) recordExpressionComparison(articles []model.Article, dynamic map[string][]model.Expression) {
	for _, article := range articles {
		currentSet := expressionTextSet(article.Expressions)
		dynamicSet := expressionTextSet(dynamic[article.ID])
		for key := range currentSet {
			if _, ok := dynamicSet[key]; ok {
				e.stats.overlap.Add(1)
			} else {
				e.stats.currentOnly.Add(1)
			}
		}
		for key := range dynamicSet {
			if _, ok := currentSet[key]; !ok {
				e.stats.dynamicOnly.Add(1)
			}
		}
		e.stats.dynamicSuggestions.Add(uint64(len(dynamicSet)))
	}
}

func (e *ExpressionEngine) modelVersion() string {
	if e == nil || e.semantic == nil {
		return ""
	}
	return e.semantic.modelVersion()
}

func (e *ExpressionEngine) Stats() ExpressionStats {
	if e == nil {
		return ExpressionStats{}
	}
	return ExpressionStats{
		Enabled: e.config.Enabled, Mode: e.config.Mode, Builds: e.stats.builds.Load(), ResultCacheHits: e.stats.resultCacheHits.Load(),
		SemanticAttempts: e.stats.semanticAttempts.Load(), SemanticSuccesses: e.stats.semanticSuccesses.Load(), SemanticFailures: e.stats.semanticFailures.Load(),
		CandidatesGenerated: e.stats.candidatesGenerated.Load(), CandidatesRanked: e.stats.candidatesRanked.Load(), DynamicSuggestions: e.stats.dynamicSuggestions.Load(),
		TopicSuggestions: e.stats.topicSuggestions.Load(), CurrentOnly: e.stats.currentOnly.Load(), DynamicOnly: e.stats.dynamicOnly.Load(), Overlap: e.stats.overlap.Load(),
		LastLatencyMS: float64(e.stats.lastLatencyMicros.Load()) / 1000,
	}
}

func collectExpressionCandidates(articles []model.Article, maxPerArticle int, lexicon provider.ExpressionLexicon) (map[string]*expressionCandidate, map[string][]string) {
	candidates := map[string]*expressionCandidate{}
	articleKeys := make(map[string][]string, len(articles))
	for _, article := range articles {
		seeds := generateArticleExpressionSeeds(article, maxPerArticle)
		keys := make([]string, 0, len(seeds))
		for _, seed := range seeds {
			key := normalizeExpressionCandidate(seed.text)
			if key == "" || (!seed.curated && !passesDynamicExpressionQualityGate(seed, lexicon)) {
				continue
			}
			candidate := candidates[key]
			if candidate == nil {
				candidate = &expressionCandidate{
					expressionSeed: seed,
					articleIDs:     map[string]struct{}{}, eventIDs: map[string]struct{}{}, sourceIDs: map[string]struct{}{},
				}
				candidates[key] = candidate
			} else {
				if seed.curated {
					candidate.curated = true
					candidate.kind = seed.kind
					candidate.cefr = seed.cefr
				}
				candidate.properName = candidate.properName && seed.properName
			}
			candidate.articleIDs[article.ID] = struct{}{}
			eventID := strings.TrimSpace(article.EventID)
			if eventID == "" {
				eventID = "article:" + article.ID
			}
			candidate.eventIDs[eventID] = struct{}{}
			sourceID := strings.TrimSpace(string(article.SourceID))
			if sourceID == "" {
				sourceID = "publisher:" + strings.ToLower(strings.TrimSpace(article.Publisher))
			}
			if sourceID != "publisher:" {
				candidate.sourceIDs[sourceID] = struct{}{}
			}
			keys = append(keys, key)
		}
		sort.Strings(keys)
		articleKeys[article.ID] = dedupeStrings(keys)
	}
	return candidates, articleKeys
}

func fillLocalExpressionSuggestions(title, summary string, current []model.Expression, target int, lexicon provider.ExpressionLexicon) []model.Expression {
	out := append([]model.Expression(nil), current...)
	if target <= 0 || len(out) >= target {
		return out
	}
	limit := min(target, len(out)+maxLocalDynamicFallbackAdditions)

	seen := make(map[string]struct{}, len(out))
	for _, expression := range out {
		key := normalizeExpressionCandidate(expression.Text)
		if key != "" {
			seen[key] = struct{}{}
		}
	}

	type localCandidate struct {
		seed     expressionSeed
		score    int
		position int
	}
	text := strings.TrimSpace(title + ". " + summary)
	lower := strings.ToLower(text)
	candidates := make([]localCandidate, 0, defaultExpressionMaxArticleCandidates)
	for _, seed := range generateArticleExpressionSeeds(model.Article{Title: title, Summary: summary}, defaultExpressionMaxArticleCandidates) {
		key := normalizeExpressionCandidate(seed.text)
		if key == "" || seed.curated || !passesDynamicExpressionQualityGate(seed, lexicon) {
			continue
		}
		if _, exists := seen[key]; exists {
			continue
		}
		score := localExpressionSeedScore(seed)
		if score < minLocalDynamicExpressionScore {
			continue
		}
		position := strings.Index(lower, key)
		if position < 0 {
			position = len(lower)
		}
		candidates = append(candidates, localCandidate{seed: seed, score: score, position: position})
	}
	sort.SliceStable(candidates, func(i, j int) bool {
		if candidates[i].score != candidates[j].score {
			return candidates[i].score > candidates[j].score
		}
		if candidates[i].position != candidates[j].position {
			return candidates[i].position < candidates[j].position
		}
		return candidates[i].seed.text < candidates[j].seed.text
	})

	for _, candidate := range candidates {
		if len(out) >= limit {
			break
		}
		seed := candidate.seed
		key := normalizeExpressionCandidate(seed.text)
		if _, exists := seen[key]; exists {
			continue
		}
		seen[key] = struct{}{}
		out = append(out, model.Expression{
			ID: expressionID(key), Text: key, Kind: seed.kind, CEFRLevel: seed.cefr, Dynamic: true,
		})
	}
	return out
}

var localExpressionWeakWords = map[string]struct{}{
	"all": {}, "key": {}, "largest": {}, "latest": {}, "live": {}, "longer": {}, "many": {}, "more": {}, "most": {},
	"new": {}, "quickly": {}, "said": {}, "say": {}, "says": {}, "secret": {}, "some": {}, "today": {}, "updates": {},
}

func localExpressionSeedScore(seed expressionSeed) int {
	score := reusableExpressionScore(seed.wordCount, seed.text)
	switch seed.wordCount {
	case 2:
		score += 12
	case 3:
		score += 10
	case 4:
		score += 2
	case 1:
		// A standalone fallback word is useful only when it is substantial;
		// prefer reusable multi-word language when the RSS excerpt provides it.
		if len([]rune(seed.text)) < 7 {
			return 0
		}
		score -= 2
	}
	if seed.properName {
		score -= 40
	}
	for _, word := range wordPattern.FindAllString(strings.ToLower(seed.text), -1) {
		word = strings.Trim(word, "'-")
		if _, weak := localExpressionWeakWords[word]; weak {
			score -= 12
		}
		if _, weak := localTopicWeakWords[word]; weak {
			score -= 12
		}
		if _, action := localTopicActionWords[word]; action {
			score -= 10
		}
	}
	return score
}

// phrasalVerbParticles are the adverbial particles that form phrasal verbs
// ("ramp up", "stand out", "back down"). Prepositions that also head ordinary
// phrases ("over", "in", "on") are left out: "protests over", "grows over" are
// noun/verb + preposition fragments, and the lexicon admits lexicalized ones.
var phrasalVerbParticles = map[string]struct{}{
	"up": {}, "down": {}, "out": {}, "off": {}, "back": {}, "away": {}, "aside": {}, "apart": {},
}

// phrasalVerbNonVerbs are function words the lexicon also lists as verbs.
var phrasalVerbNonVerbs = map[string]struct{}{
	"can": {}, "could": {}, "did": {}, "do": {}, "does": {}, "may": {}, "might": {}, "must": {}, "said": {}, "say": {},
	"says": {}, "shall": {}, "should": {}, "would": {},
}

// passesDynamicExpressionQualityGate admits a generated (non-curated) n-gram
// only when it is a real multiword expression: an entry of the offline
// lexicon ("holiday season", "take place", "carry out") or a verb followed by
// an adverbial particle ("ramp up", "stands out"). Shape alone cannot tell
// "strong demand" from "trump backlash" or "shares slid", so free word
// combinations are not suggested; no dictionary would gloss them either.
func passesDynamicExpressionQualityGate(seed expressionSeed, lexicon provider.ExpressionLexicon) bool {
	if seed.curated {
		return true
	}
	words, ok := dynamicExpressionShapeWords(seed)
	if !ok || lexicon == nil {
		return false
	}
	if isPhrasalVerb(words, seed.followedByAmount, lexicon) {
		return true
	}
	return len(lexicon.PartsOfSpeech(strings.Join(words, " "))) > 0
}

// passesDynamicExpressionShape is the lexicon-free part of the gate: 2-4 words,
// no proper name, possessive or contraction fragment, no stopword at either
// end. The lexical overlay re-checks it as a guard on already-gated output.
func passesDynamicExpressionShape(seed expressionSeed) bool {
	if seed.curated {
		return true
	}
	_, ok := dynamicExpressionShapeWords(seed)
	return ok
}

func dynamicExpressionShapeWords(seed expressionSeed) ([]string, bool) {
	words := wordPattern.FindAllString(strings.ToLower(seed.text), -1)
	if len(words) < 2 || len(words) > 4 || seed.properName {
		return nil, false
	}
	for i, raw := range words {
		words[i] = strings.Trim(raw, "'-")
		if len([]rune(words[i])) < 2 || strings.HasSuffix(raw, "'s") || strings.HasSuffix(raw, "s'") {
			// Possessive fragments ("china's tech", "passengers' rail") are not units.
			return nil, false
		}
		if _, contraction := dynamicExpressionContractionScaffolds[words[i]]; contraction {
			return nil, false
		}
	}
	if _, stop := expressionBoundaryStopwords[words[0]]; stop {
		return nil, false
	}
	if _, stop := expressionBoundaryStopwords[words[len(words)-1]]; stop {
		return nil, false
	}
	return words, true
}

func isPhrasalVerb(words []string, followedByAmount bool, lexicon provider.ExpressionLexicon) bool {
	if len(words) != 2 || followedByAmount {
		return false
	}
	if _, particle := phrasalVerbParticles[words[1]]; !particle {
		return false
	}
	if _, stop := expressionStopwords[words[0]]; stop {
		return false
	}
	if _, nonVerb := phrasalVerbNonVerbs[words[0]]; nonVerb {
		return false
	}
	for _, partOfSpeech := range lexicon.PartsOfSpeech(words[0]) {
		if strings.EqualFold(partOfSpeech, "verb") {
			return true
		}
	}
	return false
}

// expressionTokenPattern keeps numbers as tokens so n-grams never bridge them
// and an amount after a candidate is visible.
var expressionTokenPattern = regexp.MustCompile(`[A-Za-z][A-Za-z'-]*|[0-9][0-9.,%]*`)

var expressionAmountWords = map[string]struct{}{
	"about": {}, "almost": {}, "around": {}, "nearly": {}, "roughly": {}, "some": {}, "percent": {},
	"one": {}, "two": {}, "three": {}, "four": {}, "five": {}, "six": {}, "seven": {}, "eight": {}, "nine": {}, "ten": {},
}

func isNumberToken(token string) bool {
	return token != "" && token[0] >= '0' && token[0] <= '9'
}

func isAmountToken(token string) bool {
	if isNumberToken(token) {
		return true
	}
	_, amount := expressionAmountWords[strings.ToLower(token)]
	return amount
}

func generateArticleExpressionSeeds(article model.Article, maxCandidates int) []expressionSeed {
	if maxCandidates <= 0 {
		maxCandidates = defaultExpressionMaxArticleCandidates
	}
	text := boundedSemanticText(strings.TrimSpace(article.Title+". "+article.Summary), maxSemanticTextBytes)
	byKey := map[string]expressionSeed{}
	for _, expression := range recommendExpressions(text) {
		key := normalizeExpressionCandidate(expression.Text)
		if key == "" {
			continue
		}
		byKey[key] = expressionSeed{text: key, kind: expression.Kind, cefr: expression.CEFRLevel, curated: true, wordCount: len(wordPattern.FindAllString(key, -1))}
	}

	tokenBudget := maxExpressionTokensPerArticle
	seedBudget := maxExpressionSeedsPerArticle
	for _, segment := range expressionBoundarySplitPattern.Split(text, -1) {
		words := expressionTokenPattern.FindAllString(segment, -1)
		if len(words) == 0 {
			continue
		}
		if len(words) > tokenBudget {
			words = words[:tokenBudget]
		}
		tokenBudget -= len(words)
		for start := 0; start < len(words) && seedBudget > 0; start++ {
			for size := 1; size <= 4 && start+size <= len(words) && seedBudget > 0; size++ {
				window := words[start : start+size]
				if isNumberToken(window[size-1]) {
					break
				}
				candidateText := normalizeExpressionCandidate(strings.Join(window, " "))
				if !validDynamicExpressionCandidate(window, candidateText) {
					continue
				}
				seedBudget--
				followedByAmount := start+size < len(words) && isAmountToken(words[start+size])
				existing, ok := byKey[candidateText]
				if ok && existing.curated {
					continue
				}
				byKey[candidateText] = expressionSeed{
					text: candidateText, kind: dynamicExpressionKind(size), properName: likelyProperName(window), wordCount: size,
					followedByAmount: followedByAmount || (ok && existing.followedByAmount),
				}
			}
		}
		if tokenBudget <= 0 || seedBudget <= 0 {
			break
		}
	}
	seeds := make([]expressionSeed, 0, len(byKey))
	for _, seed := range byKey {
		seeds = append(seeds, seed)
	}
	sort.Slice(seeds, func(i, j int) bool {
		left, right := seedPreScore(seeds[i]), seedPreScore(seeds[j])
		if left != right {
			return left > right
		}
		return seeds[i].text < seeds[j].text
	})
	if len(seeds) > maxCandidates {
		seeds = seeds[:maxCandidates]
	}
	return seeds
}

func validDynamicExpressionCandidate(words []string, normalized string) bool {
	if len(words) == 0 || len(words) > 4 || normalized == "" || len(normalized) > maxExpressionCandidateBytes {
		return false
	}
	if len(words) == 1 && len([]rune(normalized)) < 5 {
		return false
	}
	if len(words) > 1 && len([]rune(normalized)) < 5 {
		return false
	}
	allStopwords := true
	for _, word := range words {
		if len(word) > 40 {
			return false
		}
		if _, stop := expressionStopwords[strings.ToLower(strings.Trim(word, "'-"))]; !stop {
			allStopwords = false
		}
	}
	if allStopwords {
		return false
	}
	if len(words) > 1 {
		first := strings.ToLower(strings.Trim(words[0], "'-"))
		last := strings.ToLower(strings.Trim(words[len(words)-1], "'-"))
		if _, stop := expressionBoundaryStopwords[first]; stop {
			return false
		}
		if _, stop := expressionBoundaryStopwords[last]; stop {
			return false
		}
	}
	lower := strings.ToLower(normalized)
	for _, marker := range expressionBoilerplateMarkers {
		if strings.Contains(lower, marker) {
			return false
		}
	}
	return true
}

func normalizeExpressionCandidate(value string) string {
	return strings.ToLower(strings.Join(strings.Fields(strings.TrimSpace(value)), " "))
}

func likelyProperName(words []string) bool {
	if len(words) == 0 {
		return false
	}
	for _, word := range words {
		runes := []rune(strings.Trim(word, "'-"))
		if len(runes) == 0 || !unicode.IsUpper(runes[0]) {
			return false
		}
	}
	return true
}

func dynamicExpressionKind(wordCount int) string {
	if wordCount <= 1 {
		return "WORD"
	}
	return "PHRASE"
}

func seedPreScore(seed expressionSeed) int {
	score := reusableExpressionScore(seed.wordCount, seed.text)
	if seed.curated {
		score += 100
	}
	if seed.properName {
		score -= 20
	}
	return score
}

func selectGlobalExpressionCandidates(candidates map[string]*expressionCandidate, limit int) []string {
	keys := make([]string, 0, len(candidates))
	for key := range candidates {
		keys = append(keys, key)
	}
	sort.Slice(keys, func(i, j int) bool {
		left, right := candidatePreScore(candidates[keys[i]]), candidatePreScore(candidates[keys[j]])
		if left != right {
			return left > right
		}
		return keys[i] < keys[j]
	})
	if limit > 0 && len(keys) > limit {
		keys = keys[:limit]
	}
	return keys
}

func candidatePreScore(candidate *expressionCandidate) int {
	if candidate == nil {
		return 0
	}
	score := len(candidate.eventIDs)*24 + len(candidate.sourceIDs)*30 + reusableExpressionScore(candidate.wordCount, candidate.text)
	if candidate.curated {
		score += 100
	}
	if candidate.properName {
		score -= 24
	}
	return score
}

func scoreExpressionCandidate(candidate *expressionCandidate, similarity float64) int {
	if candidate == nil {
		return -1 << 30
	}
	if similarity < 0 {
		similarity = 0
	}
	if similarity > 1 {
		similarity = 1
	}
	score := int(math.Round(similarity * 60))
	score += min(len(candidate.eventIDs), 4) * 14
	score += min(len(candidate.sourceIDs), 4) * 12
	score += reusableExpressionScore(candidate.wordCount, candidate.text)
	if candidate.curated {
		score += 18
	}
	if candidate.properName {
		score -= 30
	}
	if candidate.wordCount == 1 && !candidate.curated {
		score -= 6
	}
	return score
}

func reusableExpressionScore(wordCount int, text string) int {
	score := 0
	switch wordCount {
	case 2, 3:
		score = 18
	case 4:
		score = 12
	case 1:
		score = 4
	}
	for _, marker := range []string{" up", " down", " out", " back", " over", " ahead", " pressure", " demand", " outlook", " concerns"} {
		if strings.Contains(" "+text, marker) {
			score += 3
			break
		}
	}
	return score
}

func candidateExpression(candidate *expressionCandidate) model.Expression {
	if candidate == nil {
		return model.Expression{}
	}
	return model.Expression{
		ID: expressionID(candidate.text), Text: candidate.text, Kind: candidate.kind, CEFRLevel: candidate.cefr, Dynamic: !candidate.curated,
	}
}

func topScoredExpressions(scored []scoredExpression, limit int) []model.Expression {
	sort.Slice(scored, func(i, j int) bool {
		if scored[i].score != scored[j].score {
			return scored[i].score > scored[j].score
		}
		return scored[i].key < scored[j].key
	})
	if limit > 0 && len(scored) > limit {
		scored = scored[:limit]
	}
	out := make([]model.Expression, 0, len(scored))
	seen := map[string]struct{}{}
	for _, item := range scored {
		key := normalizeExpressionCandidate(item.expression.Text)
		if key == "" {
			continue
		}
		if _, exists := seen[key]; exists {
			continue
		}
		seen[key] = struct{}{}
		out = append(out, item.expression)
	}
	return out
}

func candidateOccursInArticles(candidate *expressionCandidate, articleIDs map[string]struct{}) bool {
	if candidate == nil {
		return false
	}
	for articleID := range candidate.articleIDs {
		if _, ok := articleIDs[articleID]; ok {
			return true
		}
	}
	return false
}

func applyCurrentTopicExpressions(articles []model.Article, topics []model.Topic, limit int) {
	articleByID := make(map[string]model.Article, len(articles))
	for _, article := range articles {
		articleByID[article.ID] = article
	}
	for i := range topics {
		type counted struct {
			expression model.Expression
			count      int
		}
		byText := map[string]*counted{}
		for _, articleID := range topics[i].ArticleIDs {
			article, ok := articleByID[articleID]
			if !ok {
				continue
			}
			for _, expression := range article.Expressions {
				key := normalizeExpressionCandidate(expression.Text)
				if key == "" {
					continue
				}
				entry := byText[key]
				if entry == nil {
					copyExpression := expression
					entry = &counted{expression: copyExpression}
					byText[key] = entry
				}
				entry.count++
			}
		}
		entries := make([]counted, 0, len(byText))
		for _, entry := range byText {
			entries = append(entries, *entry)
		}
		sort.Slice(entries, func(a, b int) bool {
			if entries[a].count != entries[b].count {
				return entries[a].count > entries[b].count
			}
			return entries[a].expression.Text < entries[b].expression.Text
		})
		if limit > 0 && len(entries) > limit {
			entries = entries[:limit]
		}
		topics[i].Expressions = make([]model.Expression, 0, len(entries))
		for _, entry := range entries {
			topics[i].Expressions = append(topics[i].Expressions, entry.expression)
		}
		topics[i].ExpressionCount = len(topics[i].Expressions)
	}
}

func expressionSnapshotKey(articles []model.Article, events []model.Event, topics []model.Topic, modelVersion string, cfg ExpressionConfig) string {
	prefix := strings.Join([]string{
		modelVersion, cfg.Mode, boolString(cfg.Enabled), strconv.Itoa(cfg.MaxCandidates), strconv.Itoa(cfg.MaxArticleCandidates),
		strconv.Itoa(cfg.MaxArticleSuggestions), strconv.Itoa(cfg.MaxTopicSuggestions),
	}, "|")
	entries := make([]string, 0, len(articles)+len(events)+len(topics))
	for _, article := range articles {
		expressions := make([]string, 0, len(article.Expressions))
		for _, expression := range article.Expressions {
			expressions = append(expressions, normalizeExpressionCandidate(expression.Text)+":"+expression.CEFRLevel)
		}
		sort.Strings(expressions)
		entries = append(entries, "article:"+stableArticleIdentity(article)+":"+semanticArticleText(article)+":"+article.EventID+":"+strings.Join(article.TopicIDs, ",")+":"+strings.Join(expressions, ","))
	}
	for _, event := range events {
		entries = append(entries, "event:"+event.ID+":"+strings.Join(event.ArticleIDs, ",")+":"+strings.Join(event.TopicIDs, ","))
	}
	for _, topic := range topics {
		entries = append(entries, "topic:"+topic.ID+":"+strings.Join(topic.ArticleIDs, ","))
	}
	sort.Strings(entries)
	sum := sha256.Sum256([]byte(prefix + "\n" + strings.Join(entries, "\n")))
	return hex.EncodeToString(sum[:])
}

func expressionTextSet(expressions []model.Expression) map[string]struct{} {
	out := make(map[string]struct{}, len(expressions))
	for _, expression := range expressions {
		if key := normalizeExpressionCandidate(expression.Text); key != "" {
			out[key] = struct{}{}
		}
	}
	return out
}

func dedupeStrings(values []string) []string {
	out := make([]string, 0, len(values))
	var previous string
	for i, value := range values {
		if i > 0 && value == previous {
			continue
		}
		out = append(out, value)
		previous = value
	}
	return out
}

func cloneExpressionBuildResult(result expressionBuildResult) expressionBuildResult {
	return expressionBuildResult{articles: cloneArticles(result.articles), topics: cloneTopics(result.topics)}
}
