package free

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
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
)

type Provider struct {
	client            *http.Client
	dictionaryBase    string
	translateBase     string
	enrichmentTimeout time.Duration
	cacheTTL          time.Duration
	now               func() time.Time
	mu                sync.Mutex
	translations      map[string]cachedTranslation
	dictionaries      map[string]cachedDictionary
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
	return newProvider(newProviderHTTPClient(), defaultDictionaryBase, defaultTranslateBase)
}

func NewProviderWithClient(client *http.Client, dictionaryBase, translateBase string) *Provider {
	if client == nil {
		client = newProviderHTTPClient()
	}
	return newProvider(client, dictionaryBase, translateBase)
}

func newProvider(client *http.Client, dictionaryBase, translateBase string) *Provider {
	return &Provider{
		client:            client,
		dictionaryBase:    strings.TrimRight(dictionaryBase, "/") + "/",
		translateBase:     translateBase,
		enrichmentTimeout: defaultRequestTimeout,
		cacheTTL:          defaultCacheTTL,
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

func (p *Provider) Enrich(ctx context.Context, request enrich.Request) (model.EnrichmentResult, error) {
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
	result := model.EnrichmentResult{Provider: p.Name(), Partial: dictionaryErr != nil}
	lemma := strings.ToLower(term)
	result.Lemma = &lemma
	meaning := model.EnrichedMeaning{MeaningText: gloss, Position: 1, IsVerified: false, SourceName: stringPtr(p.Name())}
	if dictionaryErr == nil {
		if entry.Phonetic != "" {
			phonetic := entry.Phonetic
			result.PrimaryPhonetic = &phonetic
			result.Pronunciations = append(result.Pronunciations, model.EnrichedPronunciation{
				Locale: "en-US", System: "IPA", Phonetic: phonetic,
				SourceName: stringPtr("dictionaryapi.dev"), IsPrimary: true,
			})
		}
		if entry.PartOfSpeech != "" {
			meaning.PartOfSpeech = stringPtr(entry.PartOfSpeech)
		}
		if entry.Definition != "" {
			if translated, translateErr := p.translate(ctx, entry.Definition); translateErr == nil {
				meaning.DefinitionText = stringPtr(translated)
			} else {
				result.Partial = true
			}
		}
		if entry.Example != "" {
			meaning.ExampleSentence = stringPtr(entry.Example)
			if translated, translateErr := p.translate(ctx, entry.Example); translateErr == nil {
				meaning.ExampleTranslation = stringPtr(translated)
			} else {
				result.Partial = true
			}
		}
	}
	result.Meanings = []model.EnrichedMeaning{meaning}
	return result, nil
}

type dictionaryEntry struct {
	Phonetic, PartOfSpeech, Definition, Example string
}

func (p *Provider) dictionary(ctx context.Context, term string) (dictionaryEntry, error) {
	cacheKey := strings.ToLower(strings.TrimSpace(term))
	if cached, ok := p.getDictionary(cacheKey); ok {
		return cached, nil
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, p.dictionaryBase+url.PathEscape(term), nil)
	if err != nil {
		return dictionaryEntry{}, err
	}
	resp, err := p.client.Do(req)
	if err != nil {
		return dictionaryEntry{}, fmt.Errorf("%w: dictionary request", enrich.ErrUnavailable)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return dictionaryEntry{}, providerStatusError("dictionary", resp.StatusCode, resp.Header.Get("Retry-After"), p.now())
	}
	var payload []struct {
		Phonetic  string `json:"phonetic"`
		Phonetics []struct {
			Text string `json:"text"`
		} `json:"phonetics"`
		Meanings []struct {
			PartOfSpeech string `json:"partOfSpeech"`
			Definitions  []struct {
				Definition string `json:"definition"`
				Example    string `json:"example"`
			} `json:"definitions"`
		} `json:"meanings"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, maxProviderResponse)).Decode(&payload); err != nil || len(payload) == 0 {
		return dictionaryEntry{}, fmt.Errorf("%w: invalid dictionary response", enrich.ErrUnavailable)
	}
	entry := dictionaryEntry{Phonetic: payload[0].Phonetic}
	if entry.Phonetic == "" {
		for _, candidate := range payload[0].Phonetics {
			if candidate.Text != "" {
				entry.Phonetic = candidate.Text
				break
			}
		}
	}
	for _, meaning := range payload[0].Meanings {
		if len(meaning.Definitions) == 0 {
			continue
		}
		entry.PartOfSpeech = meaning.PartOfSpeech
		entry.Definition = meaning.Definitions[0].Definition
		entry.Example = meaning.Definitions[0].Example
		break
	}
	p.putDictionary(cacheKey, entry)
	return entry, nil
}

func (p *Provider) translate(ctx context.Context, text string) (string, error) {
	cacheKey := strings.TrimSpace(text)
	if cached, ok := p.getTranslation(cacheKey); ok {
		return cached, nil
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
	resp, err := p.client.Do(req)
	if err != nil {
		return "", fmt.Errorf("%w: translation request", enrich.ErrUnavailable)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", providerStatusError("translation", resp.StatusCode, resp.Header.Get("Retry-After"), p.now())
	}
	var payload struct {
		ResponseData struct {
			TranslatedText string `json:"translatedText"`
		} `json:"responseData"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, maxProviderResponse)).Decode(&payload); err != nil {
		return "", fmt.Errorf("%w: invalid translation response", enrich.ErrUnavailable)
	}
	translated := strings.TrimSpace(payload.ResponseData.TranslatedText)
	if translated == "" {
		return "", fmt.Errorf("%w: empty translation", enrich.ErrUnavailable)
	}
	p.putTranslation(cacheKey, translated)
	return translated, nil
}

func providerStatusError(component string, status int, retryAfterHeader string, now time.Time) error {
	base := fmt.Errorf("%w: %s status %d", enrich.ErrUnavailable, component, status)
	if status == http.StatusTooManyRequests {
		if after := parseRetryAfter(retryAfterHeader, now); after > 0 {
			return &enrich.RetryAfterError{After: after, Err: base}
		}
		return base
	}
	if status == http.StatusRequestTimeout || status == http.StatusTooEarly || status >= 500 {
		return base
	}
	if status >= 400 && status < 500 {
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
