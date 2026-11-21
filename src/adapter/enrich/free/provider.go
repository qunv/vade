package free

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"math"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"slices"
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
	defaultTranslateBase    = "https://api.mymemory.translated.net/get"
	defaultRequestTimeout   = 8 * time.Second
	defaultCacheTTL         = 6 * time.Hour
	maxProviderResponse     = 1 << 20
	maxProviderCacheEntries = 2048
	maxDictionaryRawSenses  = 24
	maxCanonicalSenses      = 4
	maxSynonymsPerSense     = 8
)

type Config struct {
	DictionaryBaseURL     string
	TranslationBaseURL    string
	Timeout               time.Duration
	CacheTTL              time.Duration
	MaxRequestsPerMinute  int
	MaxConcurrentRequests int
	// Lexicon is the offline EN->VI lexicon. When it knows a term, meanings come
	// from it and the translator is asked only for the headword, as a ranking
	// signal (see enrichOffline). nil keeps the network-only behaviour.
	Lexicon lexicon.Lookup
}

type Provider struct {
	client            *http.Client
	dictionaryBase    string
	translateBase     string
	lexicon           lexicon.Lookup
	enrichmentTimeout time.Duration
	cacheTTL          time.Duration
	maxRequests       int
	now               func() time.Time
	mu                sync.Mutex
	translations      map[string]cachedTranslation
	dictionaries      map[string]cachedDictionary
	translationFlight singleflight.Group
	dictionaryFlight  singleflight.Group
	requestSlots      chan struct{}
	quotaWindowStart  time.Time
	// translationBlockedUntil is set from the translation provider's retry hint
	// (quota/rate limit); until then translate fails fast without an HTTP request.
	translationBlockedUntil time.Time
	quotaCount              int
	enrichRequests          atomic.Uint64
	successes               atomic.Uint64
	partials                atomic.Uint64
	failures                atomic.Uint64
	externalRequests        atomic.Uint64
	cacheHits               atomic.Uint64
	rateLimited             atomic.Uint64
	quotaRejected           atomic.Uint64
	permanentRejected       atomic.Uint64
}

type cachedTranslation struct {
	value        string
	alternatives []string
	expiresAt    time.Time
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
	if config.MaxConcurrentRequests <= 0 {
		config.MaxConcurrentRequests = 8
	}
	return &Provider{
		client:            client,
		dictionaryBase:    strings.TrimRight(config.DictionaryBaseURL, "/") + "/",
		translateBase:     config.TranslationBaseURL,
		lexicon:           config.Lexicon,
		enrichmentTimeout: config.Timeout,
		cacheTTL:          config.CacheTTL,
		maxRequests:       config.MaxRequestsPerMinute,
		now:               time.Now,
		translations:      make(map[string]cachedTranslation),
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

	type translationOutcome struct {
		value        string
		alternatives []string
		err          error
	}
	type dictionaryOutcome struct {
		value dictionaryEntry
		err   error
	}
	glossCh := make(chan translationOutcome, 1)
	dictionaryCh := make(chan dictionaryOutcome, 1)
	initialCtx, cancelInitial := context.WithCancel(ctx)
	go func() {
		value, translateErr := p.translateDetailed(initialCtx, term)
		glossCh <- translationOutcome{value: value.value, alternatives: value.alternatives, err: translateErr}
	}()
	go func() {
		value, dictionaryErr := p.dictionary(initialCtx, term)
		dictionaryCh <- dictionaryOutcome{value: value, err: dictionaryErr}
	}()

	glossResult := <-glossCh
	dictionaryResult := <-dictionaryCh
	cancelInitial()
	// A quota/rate-limit error carries the provider's retry hint; keep it so the
	// job waits for the quota instead of burning its attempts on a short backoff.
	var translationMu sync.Mutex
	translationErr := glossResult.err
	noteTranslationErr := func(err error) {
		translationMu.Lock()
		defer translationMu.Unlock()
		translationErr = preferRetryAfter(translationErr, err)
	}
	gloss := strings.TrimSpace(glossResult.value)
	if glossResult.err == nil && !isPlausibleVietnameseTranslation(term, gloss) {
		glossResult.err = fmt.Errorf("%w: implausible primary translation", enrich.ErrUnavailable)
		gloss = ""
	}
	entry, dictionaryErr := dictionaryResult.value, dictionaryResult.err
	if offline := p.offlineEntries(term); len(offline) > 0 {
		// Offline ranking uses every raw candidate, not the selected gloss: the
		// selector trusts MyMemory's quality score, which often favours an odd
		// memory match ("hesitate" -> "ngừng bơm") over the primary translation.
		return p.enrichOffline(term, offline, entry, dictionaryErr, glossResult.alternatives), nil
	}
	properNameFallback := (dictionaryErr != nil || len(entry.Senses) == 0) && likelyProperNameTerm(term)
	if glossResult.err != nil && (dictionaryErr != nil || len(entry.Senses) == 0) && !properNameFallback {
		return model.EnrichmentResult{}, glossResult.err
	}
	result = baseResult(term, entry, dictionaryErr)
	result.Provider, result.Partial = p.Name(), dictionaryErr != nil || glossResult.err != nil
	if dictionaryErr != nil || len(entry.Senses) == 0 {
		if properNameFallback {
			metadata, _ := json.Marshal(map[string]string{"proper_name": "true"})
			result.Meanings = []model.EnrichedMeaning{{MeaningText: term, Position: 1, IsVerified: false, SourceName: stringPtr(p.Name()), Metadata: metadata}}
			result.Partial = true
			return result, nil
		}
		result.Meanings = []model.EnrichedMeaning{{MeaningText: gloss, Position: 1, IsVerified: false, SourceName: stringPtr(p.Name())}}
		return result, nil
	}

	hasMultipleDictionarySenses := len(entry.Senses) > 1
	selectedSenses := selectCanonicalDictionarySenses(term, entry.Senses, maxCanonicalSenses)

	type senseTranslation struct {
		definition *string
		partial    bool
	}
	translations := make([]senseTranslation, len(selectedSenses))
	var translationGroup sync.WaitGroup
	for index := range selectedSenses {
		sense := selectedSenses[index]
		// Examples, and definitions the headword gloss already stands in for,
		// are left to the TRANSLATION job, which runs only for saved items.
		if sense.Definition == "" || (index == 0 && gloss != "" && !hasMultipleDictionarySenses) {
			continue
		}
		translationGroup.Add(1)
		go func() {
			defer translationGroup.Done()
			if translated, translateErr := p.translate(ctx, sense.Definition); translateErr == nil {
				translations[index].definition = stringPtr(translated)
			} else {
				translations[index].partial = true
				noteTranslationErr(translateErr)
			}
		}()
	}
	translationGroup.Wait()

	for index, sense := range selectedSenses {
		translated := translations[index]
		if translated.partial {
			result.Partial = true
		}
		meaningText := ""
		if translated.definition != nil && (hasMultipleDictionarySenses || gloss == "") {
			meaningText = strings.TrimSpace(*translated.definition)
		} else if index == 0 && gloss != "" {
			meaningText = gloss
		} else if translated.definition != nil {
			meaningText = strings.TrimSpace(*translated.definition)
		}
		if meaningText == "" {
			result.Partial = true
			continue
		}
		canonicalPosition := sense.SourcePosition
		if canonicalPosition <= 0 {
			canonicalPosition = index + 1
		}
		metadata, _ := json.Marshal(map[string]string{
			"definition_en":       sense.Definition,
			"example_en":          sense.Example,
			"dictionary_position": strconv.Itoa(canonicalPosition),
		})
		meaning := model.EnrichedMeaning{
			MeaningText: meaningText, DefinitionText: translated.definition, Position: canonicalPosition,
			IsVerified: false, SourceName: stringPtr(p.Name()), Metadata: metadata, Synonyms: append([]string(nil), sense.Synonyms...),
		}
		if sense.PartOfSpeech != "" {
			meaning.PartOfSpeech = stringPtr(sense.PartOfSpeech)
		}
		if sense.Example != "" {
			meaning.ExampleSentence = stringPtr(sense.Example)
		}
		result.Meanings = append(result.Meanings, meaning)
	}
	if len(result.Meanings) == 0 {
		if _, ok := enrich.RetryAfter(translationErr); ok {
			return model.EnrichmentResult{}, fmt.Errorf("no trustworthy translated meaning: %w", translationErr)
		}
		return model.EnrichmentResult{}, fmt.Errorf("%w: no trustworthy translated meaning", enrich.ErrUnavailable)
	}
	return result, nil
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

// enrichOffline builds meanings for a term the offline lexicon knows. It makes
// no translation request beyond the headword gloss the caller already fetched:
//
//  1. dictionary senses that align with an offline Vietnamese sense keep their
//     English definition, position evidence and synonyms;
//  2. further offline meanings follow (offline ranking: bridged senses first);
//  3. the headword translation, when available, only reorders: the first
//     candidate that matches it becomes #1. When none matches, the short
//     translation itself becomes #1, because the offline order follows an old
//     printed dictionary (clarify -> "lọc", outcome -> "hậu quả").
//
// Dictionary examples are not translated here; an aligned offline example
// with a Vietnamese translation is preferred when there is one.
func (p *Provider) enrichOffline(term string, offline []lexicon.Entry, entry dictionaryEntry, dictionaryErr error, alternatives []string) model.EnrichmentResult {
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

	usedTranslator := false
	// Only MyMemory's primary translation counts: its other candidates are
	// memory matches from unrelated contexts ("fare" -> "thức ăn") and would
	// confirm the wrong sense.
	var primary []string
	if len(alternatives) > 0 {
		primary = glossPhrases(term, alternatives[:1], p.isEnglishWord)
	}
	if len(primary) > 0 && len(candidates) > 0 {
		index, phrase, inDefinition := matchingGloss(candidates, primary)
		if inDefinition {
			// "outcome": the "hậu quả" sense's gloss reads "Hậu quả, kết quả";
			// the confirmed phrase is the better short meaning for that sense.
			candidates[index].MeaningText = phrase
		}
		gloss := primary[0]
		if index > 0 {
			promoted := candidates[index]
			copy(candidates[1:index+1], candidates[:index])
			candidates[0] = promoted
		} else if index < 0 && len(strings.Fields(gloss)) <= maxSyntheticGlossWords {
			metadata, _ := json.Marshal(map[string]string{"source": "mymemory", "role": "headword_translation"})
			synthetic := model.EnrichedMeaning{MeaningText: gloss, SourceName: stringPtr(p.Name()), Metadata: metadata, Synonyms: []string{}}
			if candidates[0].PartOfSpeech != nil {
				partOfSpeech := *candidates[0].PartOfSpeech
				synthetic.PartOfSpeech = &partOfSpeech
			}
			candidates = append([]model.EnrichedMeaning{synthetic}, candidates...)
			usedTranslator = true
		}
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
	result.Provider = providerLabel(haveDictionary, usedTranslator)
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

// maxSyntheticGlossWords bounds an unconfirmed headword translation used as
// meaning #1: longer outputs are sentence-like memory matches
// ("tại hạ thấy rất an tâm"), not glosses.
const maxSyntheticGlossWords = 4

// matchingGloss finds the candidate the headword translation phrases confirm,
// trying every phrase against short meanings before any definition. A meaning
// matches when it contains the phrase, or when a multiword meaning is inside
// the phrase ("phần" alone must not match "cổ phần"). It returns -1 when
// nothing matches, and whether the match was only in the definition.
func matchingGloss(candidates []model.EnrichedMeaning, phrases []string) (int, string, bool) {
	for _, phrase := range phrases {
		for index, candidate := range candidates {
			meaning := candidate.MeaningText
			if lexicon.Mentions(meaning, phrase) || (len(strings.Fields(meaning)) > 1 && lexicon.Mentions(phrase, meaning)) {
				return index, phrase, false
			}
		}
	}
	for _, phrase := range phrases {
		for index, candidate := range candidates {
			if candidate.DefinitionText != nil && lexicon.Mentions(*candidate.DefinitionText, phrase) {
				return index, phrase, true
			}
		}
	}
	return -1, "", false
}

// glossPhrases splits the headword translation candidates (primary first) into
// clean Vietnamese phrases: "tự hào, kiêu hãnh" -> "tự hào", "kiêu hãnh".
// Markup, untranslated echoes, English words and non-Vietnamese strings are dropped.
func glossPhrases(term string, alternatives []string, isEnglish func(string) bool) []string {
	out := make([]string, 0, len(alternatives)*2)
	for _, alternative := range alternatives {
		if strings.ContainsAny(alternative, "<>{}[]|") {
			continue
		}
		for _, part := range strings.FieldsFunc(alternative, func(r rune) bool { return r == ',' || r == ';' || r == '/' }) {
			phrase := normalizeGloss(part)
			if phrase == "" || len([]rune(phrase)) > 60 || !isPlausibleVietnameseTranslation(term, phrase) || slices.Contains(out, phrase) ||
				(isASCII(phrase) && isEnglish != nil && isEnglish(phrase)) {
				continue
			}
			out = append(out, phrase)
		}
	}
	return out
}

func isASCII(text string) bool {
	for _, r := range text {
		if r > unicode.MaxASCII {
			return false
		}
	}
	return true
}

// isEnglishWord reports whether the offline lexicon knows text as English.
func (p *Provider) isEnglishWord(text string) bool {
	return len(p.offlineEntries(text)) > 0
}

// normalizeGloss trims punctuation and lower-cases shouting ("GIÁ VÉ") and a
// capitalized first word ("Làm rõ." -> "làm rõ"), keeping short acronyms.
func normalizeGloss(gloss string) string {
	gloss = strings.Trim(strings.TrimSpace(gloss), " .;,:?!\"'“”‘’()")
	gloss = strings.Join(strings.Fields(gloss), " ")
	runes := []rune(gloss)
	if len(runes) > 4 && strings.ToUpper(gloss) == gloss && strings.ToLower(gloss) != gloss {
		return strings.ToLower(gloss)
	}
	if len(runes) > 1 && unicode.IsUpper(runes[0]) && unicode.IsLower(runes[1]) {
		runes[0] = unicode.ToLower(runes[0])
	}
	return string(runes)
}

// providerLabel names the backends whose content is in an offline-first result.
func providerLabel(dictionary, translator bool) string {
	parts := make([]string, 0, 3)
	if dictionary {
		parts = append(parts, "dictionaryapi")
	}
	parts = append(parts, lexicon.SourceName)
	if translator {
		parts = append(parts, "mymemory")
	}
	return strings.Join(parts, "+")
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

func normalizeDomainTranslation(source, translated string) string {
	lowerSource := strings.ToLower(source)
	if strings.Contains(lowerSource, "weight") && (strings.Contains(lowerSource, "model") || strings.Contains(lowerSource, " ai ") || strings.HasPrefix(lowerSource, "ai ")) {
		translated = strings.ReplaceAll(translated, "trọng lượng", "trọng số")
		translated = strings.ReplaceAll(translated, "Trọng lượng", "Trọng số")
	}
	return translated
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

func isPlausibleVietnameseTranslation(source, translated string) bool {
	source = strings.ToLower(strings.Join(strings.Fields(source), " "))
	translated = strings.ToLower(strings.Join(strings.Fields(translated), " "))
	if translated == "" || translated == source {
		return false
	}
	if len(strings.Fields(translated)) != 1 {
		return true
	}
	for _, r := range translated {
		if !unicode.IsLetter(r) || r <= unicode.MaxASCII {
			continue
		}
		if !strings.ContainsRune("àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ", r) {
			return false
		}
	}
	return true
}

type translationCandidate struct {
	text    string
	match   float64
	quality float64
	primary bool
	order   int
}

func parseMyMemoryNumber(raw json.RawMessage) float64 {
	if len(raw) == 0 || string(raw) == "null" {
		return 0
	}
	var number float64
	if json.Unmarshal(raw, &number) == nil {
		return number
	}
	var text string
	if json.Unmarshal(raw, &text) != nil {
		return 0
	}
	parsed, err := strconv.ParseFloat(strings.TrimSpace(text), 64)
	if err != nil {
		return 0
	}
	return parsed
}

func translationCandidateScore(source, translated string, match, quality float64, primary bool) float64 {
	match = math.Max(0, math.Min(1, match))
	quality = math.Max(0, math.Min(100, quality))
	score := match*55 + quality*0.10
	if primary {
		score += 1
	}

	sourceWords := len(strings.Fields(source))
	targetWords := len(strings.Fields(translated))
	if sourceWords <= 1 {
		switch {
		case targetWords <= 1:
			score += 22
		case targetWords == 2:
			score += 20
		case targetWords <= 4:
			score += 8
		case targetWords <= 6:
			score -= 8
		default:
			score -= 30 + float64(targetWords-7)*3
		}
		if len([]rune(translated)) > max(24, len([]rune(source))*8) && targetWords > 4 {
			score -= 12
		}
		return score
	}

	ratio := float64(targetWords) / float64(sourceWords)
	switch {
	case ratio >= 0.55 && ratio <= 2.2:
		score += 10
	case ratio >= 0.35 && ratio <= 3.0:
		score += 2
	default:
		score -= 18
	}
	return score
}

func selectTranslationCandidate(source string, candidates []translationCandidate) (string, bool) {
	merged := make([]translationCandidate, 0, len(candidates))
	indexByText := make(map[string]int, len(candidates))
	for _, candidate := range candidates {
		translated := normalizeTranslationText(candidate.text)
		if !isPlausibleVietnameseTranslation(source, translated) {
			continue
		}
		key := strings.ToLower(translated)
		if index, exists := indexByText[key]; exists {
			current := &merged[index]
			current.match = math.Max(current.match, candidate.match)
			current.quality = math.Max(current.quality, candidate.quality)
			current.primary = current.primary || candidate.primary
			if candidate.order < current.order {
				current.order = candidate.order
			}
			continue
		}
		candidate.text = translated
		indexByText[key] = len(merged)
		merged = append(merged, candidate)
	}

	bestText := ""
	bestScore := math.Inf(-1)
	bestOrder := int(^uint(0) >> 1)
	for _, candidate := range merged {
		score := translationCandidateScore(source, candidate.text, candidate.match, candidate.quality, candidate.primary)
		if score > bestScore || (math.Abs(score-bestScore) < 1e-9 && candidate.order < bestOrder) {
			bestText, bestScore, bestOrder = candidate.text, score, candidate.order
		}
	}
	return bestText, bestText != ""
}

// translation is the selected translation plus every raw candidate MyMemory
// returned (primary first), used as ranking evidence by enrichOffline.
type translation struct {
	value        string
	alternatives []string
}

// Translate implements enrich.Translator for the TRANSLATION job. It shares
// the request budget, cache and quota breaker with enrichment.
func (p *Provider) Translate(ctx context.Context, text string, sourceLanguage, targetLanguage model.LanguageCode) (string, error) {
	if sourceLanguage != "en" || targetLanguage != "vi" {
		return "", enrich.ErrUnsupportedPair
	}
	text = strings.TrimSpace(text)
	if text == "" {
		return "", fmt.Errorf("%w: empty text", enrich.ErrRejected)
	}
	if p.enrichmentTimeout > 0 {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, p.enrichmentTimeout)
		defer cancel()
	}
	return p.translate(ctx, text)
}

func (p *Provider) translate(ctx context.Context, text string) (string, error) {
	result, err := p.translateDetailed(ctx, text)
	return result.value, err
}

func (p *Provider) translateDetailed(ctx context.Context, text string) (translation, error) {
	cacheKey := strings.TrimSpace(text)
	if cached, ok := p.getTranslation(cacheKey); ok {
		p.cacheHits.Add(1)
		return cached, nil
	}
	value, err, _ := p.translationFlight.Do(cacheKey, func() (any, error) {
		if cached, ok := p.getTranslation(cacheKey); ok {
			p.cacheHits.Add(1)
			return cached, nil
		}
		if err := p.translationBlocked(); err != nil {
			return nil, err
		}
		if err := p.acquireRequestSlot(ctx); err != nil {
			return nil, err
		}
		defer p.releaseRequestSlot()
		if err := p.reserveExternalRequest(); err != nil {
			return nil, err
		}
		u, err := url.Parse(p.translateBase)
		if err != nil {
			return nil, err
		}
		q := u.Query()
		q.Set("q", text)
		q.Set("langpair", "en|vi")
		u.RawQuery = q.Encode()
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
		if err != nil {
			return nil, err
		}
		p.externalRequests.Add(1)
		resp, err := p.client.Do(req)
		if err != nil {
			return nil, fmt.Errorf("%w: translation request", enrich.ErrUnavailable)
		}
		defer resp.Body.Close()
		if resp.StatusCode == http.StatusTooManyRequests {
			body, _ := io.ReadAll(io.LimitReader(resp.Body, maxProviderResponse))
			return nil, p.translationQuotaError(resp.StatusCode, resp.Header.Get("Retry-After"), string(body))
		}
		if resp.StatusCode != http.StatusOK {
			statusErr := p.providerStatusError("translation", resp.StatusCode, resp.Header.Get("Retry-After"))
			p.blockTranslations(statusErr)
			return nil, statusErr
		}
		var payload struct {
			ResponseStatus  json.RawMessage `json:"responseStatus"`
			ResponseDetails string          `json:"responseDetails"`
			ResponseData    struct {
				TranslatedText string          `json:"translatedText"`
				Match          json.RawMessage `json:"match"`
			} `json:"responseData"`
			Matches []struct {
				Translation string          `json:"translation"`
				Match       json.RawMessage `json:"match"`
				Quality     json.RawMessage `json:"quality"`
			} `json:"matches"`
		}
		if err := json.NewDecoder(io.LimitReader(resp.Body, maxProviderResponse)).Decode(&payload); err != nil {
			return nil, fmt.Errorf("%w: invalid translation response", enrich.ErrUnavailable)
		}
		// MyMemory may report an exhausted quota inside a 200 body instead of the status line.
		if parseMyMemoryNumber(payload.ResponseStatus) == http.StatusTooManyRequests || isMyMemoryQuotaWarning(payload.ResponseData.TranslatedText) {
			return nil, p.translationQuotaError(http.StatusTooManyRequests, resp.Header.Get("Retry-After"), payload.ResponseDetails+" "+payload.ResponseData.TranslatedText)
		}
		candidates := make([]translationCandidate, 0, len(payload.Matches)+1)
		candidates = append(candidates, translationCandidate{
			text: payload.ResponseData.TranslatedText, match: parseMyMemoryNumber(payload.ResponseData.Match), primary: true, order: 0,
		})
		for index, match := range payload.Matches {
			candidates = append(candidates, translationCandidate{
				text: match.Translation, match: parseMyMemoryNumber(match.Match), quality: parseMyMemoryNumber(match.Quality), order: index + 1,
			})
		}
		translated, ok := selectTranslationCandidate(text, candidates)
		if !ok {
			return nil, fmt.Errorf("%w: no plausible translation candidate", enrich.ErrUnavailable)
		}
		result := translation{value: normalizeDomainTranslation(text, translated)}
		for _, candidate := range candidates {
			if alternative := normalizeTranslationText(candidate.text); alternative != "" && !slices.Contains(result.alternatives, alternative) {
				result.alternatives = append(result.alternatives, alternative)
			}
		}
		p.putTranslation(cacheKey, result)
		return result, nil
	})
	if err != nil {
		return translation{}, err
	}
	translated, ok := value.(translation)
	if !ok {
		return translation{}, fmt.Errorf("%w: invalid translation result", enrich.ErrUnavailable)
	}
	return translated, nil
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

// translationQuotaError keeps the shorter of the Retry-After header and the
// "NEXT AVAILABLE IN .. HOURS .. MINUTES .. SECONDS" hint in MyMemory's body; the two can disagree.
func (p *Provider) translationQuotaError(status int, retryAfterHeader, body string) error {
	after := parseRetryAfter(retryAfterHeader, p.now())
	if hint := parseMyMemoryNextAvailable(body); hint > 0 && (after <= 0 || hint < after) {
		after = hint
	}
	p.rateLimited.Add(1)
	base := fmt.Errorf("%w: translation status %d", enrich.ErrUnavailable, status)
	if after > 0 {
		err := &enrich.RetryAfterError{After: after, Err: base}
		p.blockTranslations(err)
		return err
	}
	return base
}

// blockTranslations opens the translation circuit until the error's retry hint expires.
func (p *Provider) blockTranslations(err error) {
	after, ok := enrich.RetryAfter(err)
	if !ok {
		return
	}
	until := p.now().Add(after)
	p.mu.Lock()
	defer p.mu.Unlock()
	if until.After(p.translationBlockedUntil) {
		p.translationBlockedUntil = until
	}
}

func (p *Provider) translationBlocked() error {
	now := p.now()
	p.mu.Lock()
	until := p.translationBlockedUntil
	p.mu.Unlock()
	if !now.Before(until) {
		return nil
	}
	p.quotaRejected.Add(1)
	return &enrich.RetryAfterError{After: until.Sub(now), Err: fmt.Errorf("%w: translation quota cooling down", enrich.ErrUnavailable)}
}

var myMemoryNextAvailable = regexp.MustCompile(`(?i)NEXT AVAILABLE IN\s+(\d+)\s+HOURS?\s+(\d+)\s+MINUTES?(?:\s+(\d+)\s+SECONDS?)?`)

func parseMyMemoryNextAvailable(body string) time.Duration {
	match := myMemoryNextAvailable.FindStringSubmatch(body)
	if match == nil {
		return 0
	}
	hours, _ := strconv.Atoi(match[1])
	minutes, _ := strconv.Atoi(match[2])
	seconds, _ := strconv.Atoi(match[3])
	after := time.Duration(hours)*time.Hour + time.Duration(minutes)*time.Minute + time.Duration(seconds)*time.Second
	if after <= 0 {
		return time.Second
	}
	return after
}

func isMyMemoryQuotaWarning(text string) bool {
	return strings.HasPrefix(strings.ToUpper(strings.TrimSpace(text)), "MYMEMORY WARNING")
}

// preferRetryAfter keeps the first error that carries a retry hint, otherwise the first error.
func preferRetryAfter(current, next error) error {
	if current == nil {
		return next
	}
	if _, ok := enrich.RetryAfter(current); ok {
		return current
	}
	if _, ok := enrich.RetryAfter(next); ok {
		return next
	}
	return current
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

func (p *Provider) getTranslation(key string) (translation, bool) {
	if key == "" || p.cacheTTL <= 0 {
		return translation{}, false
	}
	now := p.now()
	p.mu.Lock()
	defer p.mu.Unlock()
	entry, ok := p.translations[key]
	if !ok || !entry.expiresAt.After(now) {
		if ok {
			delete(p.translations, key)
		}
		return translation{}, false
	}
	return translation{value: entry.value, alternatives: entry.alternatives}, true
}

func (p *Provider) putTranslation(key string, value translation) {
	if key == "" || value.value == "" || p.cacheTTL <= 0 {
		return
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	p.pruneCachesLocked(p.now())
	p.translations[key] = cachedTranslation{value: value.value, alternatives: value.alternatives, expiresAt: p.now().Add(p.cacheTTL)}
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
