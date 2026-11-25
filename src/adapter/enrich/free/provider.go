// Package free is Vade's free lexical enrichment provider: the embedded
// offline Wiktionary lexicon for Vietnamese meanings plus dictionaryapi.dev for
// English senses, examples and IPA. It makes no machine-translation request.
package free

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode"

	"golang.org/x/sync/singleflight"
	"vade.dev/core/vocab/enrich"
	lexicalrank "vade.dev/core/vocab/lexical"
	"vade.dev/core/vocab/lexicon"
	"vade.dev/core/vocab/model"
)

const (
	defaultDictionaryBase   = "https://api.dictionaryapi.dev/api/v2/entries/en/"
	defaultRequestTimeout   = 8 * time.Second
	defaultCacheTTL         = 6 * time.Hour
	maxProviderResponse     = 1 << 20
	maxProviderCacheEntries = 2048
	maxDictionaryRawSenses  = 24
	maxCanonicalSenses      = 4
	maxSynonymsPerSense     = 8
)

// EnglishDefinitionSource is the meaning source of a dictionaryapi definition
// stored untranslated, for a term the offline lexicon does not know. Clients
// label these meanings as English.
const EnglishDefinitionSource = "dictionaryapi_en"

type Config struct {
	DictionaryBaseURL     string
	Timeout               time.Duration
	CacheTTL              time.Duration
	MaxRequestsPerMinute  int
	MaxConcurrentRequests int
	// Lexicon is the offline EN->VI lexicon, the only source of Vietnamese
	// meanings. nil leaves only English definitions.
	Lexicon lexicon.Lookup
}

type Provider struct {
	client            *http.Client
	dictionaryBase    string
	lexicon           lexicon.Lookup
	enrichmentTimeout time.Duration
	cacheTTL          time.Duration
	maxRequests       int
	now               func() time.Time
	mu                sync.Mutex
	dictionaries      map[string]cachedDictionary
	dictionaryFlight  singleflight.Group
	requestSlots      chan struct{}
	quotaWindowStart  time.Time
	quotaCount        int
	enrichRequests    atomic.Uint64
	successes         atomic.Uint64
	partials          atomic.Uint64
	failures          atomic.Uint64
	externalRequests  atomic.Uint64
	cacheHits         atomic.Uint64
	rateLimited       atomic.Uint64
	quotaRejected     atomic.Uint64
	permanentRejected atomic.Uint64
}

type cachedDictionary struct {
	value     dictionaryEntry
	expiresAt time.Time
}

func NewProvider() *Provider {
	return NewProviderWithConfig(Config{})
}

func NewProviderWithConfig(config Config) *Provider {
	return newProvider(newProviderHTTPClient(), config)
}

func NewProviderWithClient(client *http.Client, dictionaryBase string) *Provider {
	if client == nil {
		client = newProviderHTTPClient()
	}
	return newProvider(client, Config{DictionaryBaseURL: dictionaryBase})
}

func newProvider(client *http.Client, config Config) *Provider {
	if strings.TrimSpace(config.DictionaryBaseURL) == "" {
		config.DictionaryBaseURL = defaultDictionaryBase
	}
	if config.Timeout <= 0 {
		config.Timeout = defaultRequestTimeout
	}
	if config.CacheTTL <= 0 {
		config.CacheTTL = defaultCacheTTL
	}
	if config.MaxRequestsPerMinute == 0 {
		config.MaxRequestsPerMinute = 120
	}
	if config.MaxConcurrentRequests <= 0 {
		config.MaxConcurrentRequests = 8
	}
	return &Provider{
		client:            client,
		dictionaryBase:    strings.TrimRight(config.DictionaryBaseURL, "/") + "/",
		lexicon:           config.Lexicon,
		enrichmentTimeout: config.Timeout,
		cacheTTL:          config.CacheTTL,
		maxRequests:       config.MaxRequestsPerMinute,
		now:               time.Now,
		dictionaries:      make(map[string]cachedDictionary),
		requestSlots:      make(chan struct{}, config.MaxConcurrentRequests),
	}
}

func newProviderHTTPClient() *http.Client {
	transport := &http.Transport{
		Proxy:                 http.ProxyFromEnvironment,
		DialContext:           (&net.Dialer{Timeout: 2 * time.Second, KeepAlive: 30 * time.Second}).DialContext,
		ForceAttemptHTTP2:     true,
		MaxIdleConns:          32,
		MaxIdleConnsPerHost:   8,
		IdleConnTimeout:       90 * time.Second,
		TLSHandshakeTimeout:   3 * time.Second,
		ResponseHeaderTimeout: 4 * time.Second,
	}
	return &http.Client{Transport: transport, Timeout: defaultRequestTimeout}
}

func (p *Provider) Name() string { return "dictionaryapi+wiktionary" }

func (p *Provider) Stats() enrich.ProviderStats {
	return enrich.ProviderStats{
		Provider: p.Name(), EnrichRequests: p.enrichRequests.Load(), Successes: p.successes.Load(),
		Partials: p.partials.Load(), Failures: p.failures.Load(), ExternalRequests: p.externalRequests.Load(),
		CacheHits: p.cacheHits.Load(), RateLimited: p.rateLimited.Load(), QuotaRejected: p.quotaRejected.Load(),
		PermanentRejected: p.permanentRejected.Load(),
	}
}

// Enrich builds meanings for an English term:
//
//   - known to the offline lexicon: Vietnamese meanings from it, with aligned
//     dictionaryapi senses keeping their English definition (enrichOffline);
//   - unknown to the lexicon but known to dictionaryapi: its English
//     definitions, stored untranslated and labelled EnglishDefinitionSource;
//   - unknown to both: the term itself for a likely proper name, otherwise an
//     error (rejected for a dictionary miss, unavailable for a transient one).
func (p *Provider) Enrich(ctx context.Context, request enrich.Request) (result model.EnrichmentResult, err error) {
	p.enrichRequests.Add(1)
	defer func() {
		if err != nil {
			p.failures.Add(1)
			return
		}
		if result.Partial {
			p.partials.Add(1)
		} else {
			p.successes.Add(1)
		}
	}()
	if request.SourceLanguage != "en" || request.TranslationLanguage != "vi" {
		return model.EnrichmentResult{}, enrich.ErrUnsupportedPair
	}
	term := strings.TrimSpace(request.DisplayText)
	if term == "" {
		return model.EnrichmentResult{}, fmt.Errorf("%w: empty term", enrich.ErrRejected)
	}
	if p.enrichmentTimeout > 0 {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, p.enrichmentTimeout)
		defer cancel()
	}
	entry, dictionaryErr := p.dictionary(ctx, term)
	if offline := p.offlineEntries(term); len(offline) > 0 {
		return p.enrichOffline(term, offline, entry, dictionaryErr), nil
	}
	if dictionaryErr == nil && len(entry.Senses) > 0 {
		result = baseResult(term, entry, dictionaryErr)
		result.Meanings = englishMeanings(term, entry)
		result.Provider = "dictionaryapi"
		return result, nil
	}
	if likelyProperNameTerm(term) {
		result = baseResult(term, entry, dictionaryErr)
		metadata, _ := json.Marshal(map[string]string{"proper_name": "true"})
		result.Meanings = []model.EnrichedMeaning{{MeaningText: term, Position: 1, SourceName: stringPtr(p.Name()), Metadata: metadata}}
		result.Provider, result.Partial = p.Name(), true
		return result, nil
	}
	if dictionaryErr != nil {
		return model.EnrichmentResult{}, dictionaryErr
	}
	return model.EnrichmentResult{}, fmt.Errorf("%w: no dictionary senses", enrich.ErrRejected)
}

// baseResult carries the lemma and the dictionary pronunciation.
func baseResult(term string, entry dictionaryEntry, dictionaryErr error) model.EnrichmentResult {
	result := model.EnrichmentResult{}
	lemma := strings.ToLower(strings.TrimSpace(entry.Word))
	if lemma == "" {
		lemma = strings.ToLower(term)
	}
	result.Lemma = &lemma
	if dictionaryErr == nil && entry.Phonetic != "" {
		phonetic := entry.Phonetic
		result.PrimaryPhonetic = &phonetic
		result.Pronunciations = append(result.Pronunciations, model.EnrichedPronunciation{
			Locale: "en-US", System: "IPA", Phonetic: phonetic,
			SourceName: stringPtr("dictionaryapi.dev"), IsPrimary: true,
		})
	}
	return result
}

func (p *Provider) offlineEntries(term string) []lexicon.Entry {
	if p.lexicon == nil {
		return nil
	}
	return p.lexicon.Lookup(term)
}

// enrichOffline builds meanings for a term the offline lexicon knows:
//
//  1. dictionary senses that align with an offline Vietnamese sense keep their
//     English definition, position evidence and synonyms;
//  2. further offline meanings follow (offline ranking: bridged senses first).
//
// Positions are 1..n in that order. Curated topic words are re-ranked later by
// the editorial decorator in core.
func (p *Provider) enrichOffline(term string, offline []lexicon.Entry, entry dictionaryEntry, dictionaryErr error) model.EnrichmentResult {
	result := baseResult(term, entry, dictionaryErr)
	haveDictionary := dictionaryErr == nil && len(entry.Senses) > 0
	preferred := lexicalrank.PreferredPartOfSpeech(term)

	candidates := make([]model.EnrichedMeaning, 0, maxCanonicalSenses*2)
	seen := make(map[string]struct{})
	add := func(meaning model.EnrichedMeaning) {
		key := lexicon.NormalizeTerm(meaning.MeaningText)
		if key == "" {
			return
		}
		if _, duplicate := seen[key]; duplicate {
			return
		}
		seen[key] = struct{}{}
		candidates = append(candidates, meaning)
	}
	if haveDictionary {
		if preferred == "" {
			preferred = entry.Senses[0].PartOfSpeech
		}
		aligner := lexicon.NewAligner(offline)
		for _, sense := range selectCanonicalDictionarySenses(term, entry.Senses, maxCanonicalSenses) {
			if alignment, ok := aligner.Align(sense.Definition, sense.PartOfSpeech); ok {
				add(alignedMeaning(sense, alignment))
			}
		}
	}
	for _, meaning := range lexicon.EnrichedMeanings(lexicon.Meanings(offline, preferred, maxCanonicalSenses*2)) {
		add(meaning)
	}
	if len(candidates) > maxCanonicalSenses {
		candidates = candidates[:maxCanonicalSenses]
	}
	for index := range candidates {
		candidates[index].Position = index + 1
	}
	result.Meanings = candidates
	// A dictionary miss (404) is normal for phrases; only a transient
	// dictionary failure makes the result partial.
	result.Partial = dictionaryErr != nil && !errors.Is(dictionaryErr, enrich.ErrRejected)
	result.Provider = lexicon.SourceName
	if haveDictionary {
		result.Provider = p.Name()
	}
	return result
}

func alignedMeaning(sense dictionarySense, alignment lexicon.Alignment) model.EnrichedMeaning {
	metadata, _ := json.Marshal(map[string]string{
		"definition_en":       sense.Definition,
		"example_en":          sense.Example,
		"dictionary_position": strconv.Itoa(sense.SourcePosition),
		"source":              lexicon.SourceName,
	})
	meaning := model.EnrichedMeaning{
		MeaningText: strings.TrimSpace(alignment.Meaning), SourceName: stringPtr(lexicon.SourceName),
		Metadata: metadata, Synonyms: append([]string{}, sense.Synonyms...),
	}
	if alignment.Definition != "" {
		meaning.DefinitionText = stringPtr(alignment.Definition)
	}
	if sense.PartOfSpeech != "" {
		meaning.PartOfSpeech = stringPtr(sense.PartOfSpeech)
	}
	switch {
	case alignment.Example != nil && alignment.Example.Vietnamese != "":
		meaning.ExampleSentence = stringPtr(alignment.Example.English)
		meaning.ExampleTranslation = stringPtr(alignment.Example.Vietnamese)
	case sense.Example != "":
		meaning.ExampleSentence = stringPtr(sense.Example)
	case alignment.Example != nil:
		meaning.ExampleSentence = stringPtr(alignment.Example.English)
	}
	return meaning
}

// englishMeanings stores dictionaryapi's canonical senses untranslated, for a
// term the offline lexicon does not know. Positions keep the dictionary's
// source positions so re-enrichment matches the same senses.
func englishMeanings(term string, entry dictionaryEntry) []model.EnrichedMeaning {
	selected := selectCanonicalDictionarySenses(term, entry.Senses, maxCanonicalSenses)
	meanings := make([]model.EnrichedMeaning, 0, len(selected))
	for index, sense := range selected {
		definition := strings.TrimSpace(sense.Definition)
		if definition == "" {
			continue
		}
		position := sense.SourcePosition
		if position <= 0 {
			position = index + 1
		}
		metadata, _ := json.Marshal(map[string]string{
			"definition_en":       definition,
			"example_en":          sense.Example,
			"dictionary_position": strconv.Itoa(position),
			"meaning_language":    "en",
		})
		meaning := model.EnrichedMeaning{
			MeaningText: definition, Position: position, SourceName: stringPtr(EnglishDefinitionSource),
			Metadata: metadata, Synonyms: append([]string{}, sense.Synonyms...),
		}
		if sense.PartOfSpeech != "" {
			meaning.PartOfSpeech = stringPtr(sense.PartOfSpeech)
		}
		if sense.Example != "" {
			meaning.ExampleSentence = stringPtr(sense.Example)
		}
		meanings = append(meanings, meaning)
	}
	return meanings
}

type dictionarySense struct {
	PartOfSpeech   string
	Definition     string
	Example        string
	Synonyms       []string
	SourcePosition int
}
type dictionaryEntry struct {
	Word     string
	Phonetic string
	Senses   []dictionarySense
}

func (p *Provider) dictionary(ctx context.Context, term string) (dictionaryEntry, error) {
	cacheKey := strings.ToLower(strings.TrimSpace(term))
	if cached, ok := p.getDictionary(cacheKey); ok {
		p.cacheHits.Add(1)
		return cached, nil
	}
	value, err, _ := p.dictionaryFlight.Do(cacheKey, func() (any, error) {
		if cached, ok := p.getDictionary(cacheKey); ok {
			p.cacheHits.Add(1)
			return cached, nil
		}
		if err := p.acquireRequestSlot(ctx); err != nil {
			return nil, err
		}
		defer p.releaseRequestSlot()
		if err := p.reserveExternalRequest(); err != nil {
			return nil, err
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, p.dictionaryBase+url.PathEscape(term), nil)
		if err != nil {
			return nil, err
		}
		p.externalRequests.Add(1)
		resp, err := p.client.Do(req)
		if err != nil {
			return nil, fmt.Errorf("%w: dictionary request", enrich.ErrUnavailable)
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			return nil, p.providerStatusError("dictionary", resp.StatusCode, resp.Header.Get("Retry-After"))
		}
		var payload []struct {
			Word      string `json:"word"`
			Phonetic  string `json:"phonetic"`
			Phonetics []struct {
				Text string `json:"text"`
			} `json:"phonetics"`
			Meanings []struct {
				PartOfSpeech string   `json:"partOfSpeech"`
				Synonyms     []string `json:"synonyms"`
				Definitions  []struct {
					Definition string   `json:"definition"`
					Example    string   `json:"example"`
					Synonyms   []string `json:"synonyms"`
				} `json:"definitions"`
			} `json:"meanings"`
		}
		if err := json.NewDecoder(io.LimitReader(resp.Body, maxProviderResponse)).Decode(&payload); err != nil || len(payload) == 0 {
			return nil, fmt.Errorf("%w: invalid dictionary response", enrich.ErrUnavailable)
		}
		entry := dictionaryEntry{Word: strings.TrimSpace(payload[0].Word), Phonetic: payload[0].Phonetic}
		if entry.Phonetic == "" {
			for _, candidate := range payload[0].Phonetics {
				if candidate.Text != "" {
					entry.Phonetic = candidate.Text
					break
				}
			}
		}
		for _, meaning := range payload[0].Meanings {
			for _, definition := range meaning.Definitions {
				if strings.TrimSpace(definition.Definition) == "" {
					continue
				}
				entry.Senses = append(entry.Senses, dictionarySense{
					PartOfSpeech: meaning.PartOfSpeech, Definition: definition.Definition, Example: definition.Example,
					Synonyms: normalizedSynonyms(meaning.Synonyms, definition.Synonyms), SourcePosition: len(entry.Senses) + 1,
				})
				if len(entry.Senses) >= maxDictionaryRawSenses {
					break
				}
			}
			if len(entry.Senses) >= maxDictionaryRawSenses {
				break
			}
		}
		p.putDictionary(cacheKey, entry)
		return entry, nil
	})
	if err != nil {
		return dictionaryEntry{}, err
	}
	entry, ok := value.(dictionaryEntry)
	if !ok {
		return dictionaryEntry{}, fmt.Errorf("%w: invalid dictionary result", enrich.ErrUnavailable)
	}
	return entry, nil
}
func selectCanonicalDictionarySenses(term string, senses []dictionarySense, limit int) []dictionarySense {
	if len(senses) == 0 || limit <= 0 {
		return nil
	}
	if len(senses) < limit {
		limit = len(senses)
	}
	// Keep the earliest source positions stable so existing sense UUIDs retain
	// their semantic identity. If morphology/grammar strongly suggests a POS that
	// DictionaryAPI places later (for example above -> preposition), replace only
	// the last candidate with that later source position instead of renumbering.
	selected := append([]dictionarySense(nil), senses[:limit]...)
	preferred := lexicalrank.PreferredPartOfSpeech(term)
	if preferred == "" {
		return selected
	}
	for _, sense := range selected {
		if strings.EqualFold(strings.TrimSpace(sense.PartOfSpeech), preferred) {
			return selected
		}
	}
	for _, sense := range senses[limit:] {
		if strings.EqualFold(strings.TrimSpace(sense.PartOfSpeech), preferred) {
			selected[len(selected)-1] = sense
			break
		}
	}
	return selected
}
func likelyProperNameTerm(term string) bool {
	fields := strings.Fields(strings.TrimSpace(term))
	if len(fields) == 0 || len(fields) > 4 {
		return false
	}
	for _, field := range fields {
		runes := []rune(strings.Trim(field, "'-"))
		if len(runes) == 0 || !unicode.IsUpper(runes[0]) {
			return false
		}
	}
	return true
}
func normalizedSynonyms(groups ...[]string) []string {
	out := make([]string, 0, maxSynonymsPerSense)
	seen := make(map[string]struct{})
	for _, group := range groups {
		for _, raw := range group {
			value := strings.Join(strings.Fields(raw), " ")
			if value == "" {
				continue
			}
			key := strings.ToLower(value)
			if _, ok := seen[key]; ok {
				continue
			}
			seen[key] = struct{}{}
			out = append(out, value)
			if len(out) >= maxSynonymsPerSense {
				return out
			}
		}
	}
	return out
}
func (p *Provider) acquireRequestSlot(ctx context.Context) error {
	if p.requestSlots == nil {
		return nil
	}
	select {
	case p.requestSlots <- struct{}{}:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}
func (p *Provider) releaseRequestSlot() {
	if p.requestSlots != nil {
		<-p.requestSlots
	}
}
func (p *Provider) reserveExternalRequest() error {
	if p.maxRequests < 0 {
		return nil
	}
	now := p.now()
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.quotaWindowStart.IsZero() || now.Sub(p.quotaWindowStart) >= time.Minute {
		p.quotaWindowStart = now
		p.quotaCount = 0
	}
	if p.quotaCount >= p.maxRequests {
		p.quotaRejected.Add(1)
		after := time.Minute - now.Sub(p.quotaWindowStart)
		if after < time.Second {
			after = time.Second
		}
		return &enrich.RetryAfterError{After: after, Err: fmt.Errorf("%w: local provider quota exceeded", enrich.ErrUnavailable)}
	}
	p.quotaCount++
	return nil
}
func (p *Provider) providerStatusError(component string, status int, retryAfterHeader string) error {
	base := fmt.Errorf("%w: %s status %d", enrich.ErrUnavailable, component, status)
	if status == http.StatusTooManyRequests {
		p.rateLimited.Add(1)
		if after := parseRetryAfter(retryAfterHeader, p.now()); after > 0 {
			return &enrich.RetryAfterError{After: after, Err: base}
		}
		return base
	}
	if status == http.StatusRequestTimeout || status == http.StatusTooEarly || status >= 500 {
		return base
	}
	if status >= 400 && status < 500 {
		p.permanentRejected.Add(1)
		return fmt.Errorf("%w: %s status %d", enrich.ErrRejected, component, status)
	}
	return base
}
func parseRetryAfter(value string, now time.Time) time.Duration {
	value = strings.TrimSpace(value)
	if value == "" {
		return 0
	}
	if seconds, err := strconv.Atoi(value); err == nil && seconds > 0 {
		return time.Duration(seconds) * time.Second
	}
	if retryAt, err := http.ParseTime(value); err == nil && retryAt.After(now) {
		return retryAt.Sub(now)
	}
	return 0
}
func (p *Provider) getDictionary(key string) (dictionaryEntry, bool) {
	if key == "" || p.cacheTTL <= 0 {
		return dictionaryEntry{}, false
	}
	now := p.now()
	p.mu.Lock()
	defer p.mu.Unlock()
	entry, ok := p.dictionaries[key]
	if !ok || !entry.expiresAt.After(now) {
		if ok {
			delete(p.dictionaries, key)
		}
		return dictionaryEntry{}, false
	}
	return entry.value, true
}
func (p *Provider) putDictionary(key string, value dictionaryEntry) {
	if key == "" || p.cacheTTL <= 0 {
		return
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	p.pruneCachesLocked(p.now())
	p.dictionaries[key] = cachedDictionary{value: value, expiresAt: p.now().Add(p.cacheTTL)}
}
func (p *Provider) pruneCachesLocked(now time.Time) {
	if len(p.dictionaries) < maxProviderCacheEntries {
		return
	}
	for key, entry := range p.dictionaries {
		if !entry.expiresAt.After(now) {
			delete(p.dictionaries, key)
		}
	}
	if len(p.dictionaries) >= maxProviderCacheEntries {
		clear(p.dictionaries)
	}
}

func stringPtr(value string) *string { return &value }

var _ enrich.Provider = (*Provider)(nil)
