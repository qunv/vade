package free

import (
	"context"
	"encoding/json"
	"fmt"
	"html"
	"io"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"vade.dev/core/vocab/enrich"
	"vade.dev/core/vocab/model"
)

const (
	defaultDictionaryBase   = "https://api.dictionaryapi.dev/api/v2/entries/en/"
	defaultTranslateBase    = "https://api.mymemory.translated.net/get"
	defaultRequestTimeout   = 8 * time.Second
	defaultCacheTTL         = 6 * time.Hour
	maxProviderResponse     = 1 << 20
	maxProviderCacheEntries = 2048
	maxDictionarySenses     = 3
	maxSynonymsPerSense     = 8
)

type Config struct {
	DictionaryBaseURL    string
	TranslationBaseURL   string
	Timeout              time.Duration
	CacheTTL             time.Duration
	MaxRequestsPerMinute int
}

type Provider struct {
	client            *http.Client
	dictionaryBase    string
	translateBase     string
	enrichmentTimeout time.Duration
	cacheTTL          time.Duration
	maxRequests       int
	now               func() time.Time
	mu                sync.Mutex
	translations      map[string]cachedTranslation
	dictionaries      map[string]cachedDictionary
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

type cachedTranslation struct {
	value     string
	expiresAt time.Time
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

func NewProviderWithClient(client *http.Client, dictionaryBase, translateBase string) *Provider {
	if client == nil {
		client = newProviderHTTPClient()
	}
	return newProvider(client, Config{DictionaryBaseURL: dictionaryBase, TranslationBaseURL: translateBase})
}

func newProvider(client *http.Client, config Config) *Provider {
	if strings.TrimSpace(config.DictionaryBaseURL) == "" {
		config.DictionaryBaseURL = defaultDictionaryBase
	}
	if strings.TrimSpace(config.TranslationBaseURL) == "" {
		config.TranslationBaseURL = defaultTranslateBase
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
	return &Provider{
		client:            client,
		dictionaryBase:    strings.TrimRight(config.DictionaryBaseURL, "/") + "/",
		translateBase:     config.TranslationBaseURL,
		enrichmentTimeout: config.Timeout,
		cacheTTL:          config.CacheTTL,
		maxRequests:       config.MaxRequestsPerMinute,
		now:               time.Now,
		translations:      make(map[string]cachedTranslation),
		dictionaries:      make(map[string]cachedDictionary),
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

func (p *Provider) Name() string { return "dictionaryapi+mymemory" }

func (p *Provider) Stats() enrich.ProviderStats {
	return enrich.ProviderStats{
		Provider: p.Name(), EnrichRequests: p.enrichRequests.Load(), Successes: p.successes.Load(),
		Partials: p.partials.Load(), Failures: p.failures.Load(), ExternalRequests: p.externalRequests.Load(),
		CacheHits: p.cacheHits.Load(), RateLimited: p.rateLimited.Load(), QuotaRejected: p.quotaRejected.Load(),
		PermanentRejected: p.permanentRejected.Load(),
	}
}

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

	gloss, err := p.translate(ctx, term)
	if err != nil {
		return model.EnrichmentResult{}, err
	}
	entry, dictionaryErr := p.dictionary(ctx, term)
	result = model.EnrichmentResult{Provider: p.Name(), Partial: dictionaryErr != nil}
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
	if dictionaryErr != nil || len(entry.Senses) == 0 {
		result.Meanings = []model.EnrichedMeaning{{MeaningText: gloss, Position: 1, IsVerified: false, SourceName: stringPtr(p.Name())}}
		return result, nil
	}

	for index, sense := range entry.Senses {
		meaningText := gloss
		var definitionTranslation *string
		if sense.Definition != "" {
			if translated, translateErr := p.translate(ctx, sense.Definition); translateErr == nil {
				definitionTranslation = stringPtr(translated)
				if index > 0 {
					meaningText = translated
				}
			} else {
				result.Partial = true
			}
		}
		metadata, _ := json.Marshal(map[string]string{"definition_en": sense.Definition, "example_en": sense.Example})
		meaning := model.EnrichedMeaning{
			MeaningText: meaningText, DefinitionText: definitionTranslation, Position: index + 1,
			IsVerified: false, SourceName: stringPtr(p.Name()), Metadata: metadata, Synonyms: append([]string(nil), sense.Synonyms...),
		}
		if sense.PartOfSpeech != "" {
			meaning.PartOfSpeech = stringPtr(sense.PartOfSpeech)
		}
		if sense.Example != "" {
			meaning.ExampleSentence = stringPtr(sense.Example)
			if translated, translateErr := p.translate(ctx, sense.Example); translateErr == nil {
				meaning.ExampleTranslation = stringPtr(translated)
			} else {
				result.Partial = true
			}
		}
		result.Meanings = append(result.Meanings, meaning)
	}
	return result, nil
}

type dictionarySense struct {
	PartOfSpeech string
	Definition   string
	Example      string
	Synonyms     []string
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
	if err := p.reserveExternalRequest(); err != nil {
		return dictionaryEntry{}, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, p.dictionaryBase+url.PathEscape(term), nil)
	if err != nil {
		return dictionaryEntry{}, err
	}
	p.externalRequests.Add(1)
	resp, err := p.client.Do(req)
	if err != nil {
		return dictionaryEntry{}, fmt.Errorf("%w: dictionary request", enrich.ErrUnavailable)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return dictionaryEntry{}, p.providerStatusError("dictionary", resp.StatusCode, resp.Header.Get("Retry-After"))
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
		return dictionaryEntry{}, fmt.Errorf("%w: invalid dictionary response", enrich.ErrUnavailable)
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
				Synonyms: normalizedSynonyms(meaning.Synonyms, definition.Synonyms),
			})
			if len(entry.Senses) >= maxDictionarySenses {
				break
			}
		}
		if len(entry.Senses) >= maxDictionarySenses {
			break
		}
	}
	p.putDictionary(cacheKey, entry)
	return entry, nil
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

func normalizeTranslationText(value string) string {
	value = strings.TrimSpace(value)
	for i := 0; i < 2; i++ {
		decoded := html.UnescapeString(value)
		if decoded == value {
			break
		}
		value = decoded
	}
	value = strings.Join(strings.Fields(value), " ")
	if strings.HasPrefix(value, "**") && strings.HasSuffix(value, "**") && len(value) > 4 {
		value = strings.TrimSpace(strings.TrimSuffix(strings.TrimPrefix(value, "**"), "**"))
	} else {
		value = strings.TrimSpace(strings.TrimPrefix(value, "** "))
		value = strings.TrimSpace(strings.TrimSuffix(value, " **"))
	}
	return value
}

func (p *Provider) translate(ctx context.Context, text string) (string, error) {
	cacheKey := strings.TrimSpace(text)
	if cached, ok := p.getTranslation(cacheKey); ok {
		p.cacheHits.Add(1)
		return cached, nil
	}
	if err := p.reserveExternalRequest(); err != nil {
		return "", err
	}
	u, err := url.Parse(p.translateBase)
	if err != nil {
		return "", err
	}
	q := u.Query()
	q.Set("q", text)
	q.Set("langpair", "en|vi")
	u.RawQuery = q.Encode()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return "", err
	}
	p.externalRequests.Add(1)
	resp, err := p.client.Do(req)
	if err != nil {
		return "", fmt.Errorf("%w: translation request", enrich.ErrUnavailable)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", p.providerStatusError("translation", resp.StatusCode, resp.Header.Get("Retry-After"))
	}
	var payload struct {
		ResponseData struct {
			TranslatedText string `json:"translatedText"`
		} `json:"responseData"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, maxProviderResponse)).Decode(&payload); err != nil {
		return "", fmt.Errorf("%w: invalid translation response", enrich.ErrUnavailable)
	}
	translated := normalizeTranslationText(payload.ResponseData.TranslatedText)
	if translated == "" {
		return "", fmt.Errorf("%w: empty translation", enrich.ErrUnavailable)
	}
	p.putTranslation(cacheKey, translated)
	return translated, nil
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

func (p *Provider) getTranslation(key string) (string, bool) {
	if key == "" || p.cacheTTL <= 0 {
		return "", false
	}
	now := p.now()
	p.mu.Lock()
	defer p.mu.Unlock()
	entry, ok := p.translations[key]
	if !ok || !entry.expiresAt.After(now) {
		if ok {
			delete(p.translations, key)
		}
		return "", false
	}
	return entry.value, true
}

func (p *Provider) putTranslation(key, value string) {
	if key == "" || value == "" || p.cacheTTL <= 0 {
		return
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	p.pruneCachesLocked(p.now())
	p.translations[key] = cachedTranslation{value: value, expiresAt: p.now().Add(p.cacheTTL)}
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
	if len(p.translations) >= maxProviderCacheEntries {
		for key, entry := range p.translations {
			if !entry.expiresAt.After(now) {
				delete(p.translations, key)
			}
		}
		if len(p.translations) >= maxProviderCacheEntries {
			clear(p.translations)
		}
	}
	if len(p.dictionaries) >= maxProviderCacheEntries {
		for key, entry := range p.dictionaries {
			if !entry.expiresAt.After(now) {
				delete(p.dictionaries, key)
			}
		}
		if len(p.dictionaries) >= maxProviderCacheEntries {
			clear(p.dictionaries)
		}
	}
}

func stringPtr(value string) *string { return &value }

var _ enrich.Provider = (*Provider)(nil)
