package free

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"vade.dev/core/vocab/enrich"
	"vade.dev/core/vocab/model"
)

const (
	defaultDictionaryBase = "https://api.dictionaryapi.dev/api/v2/entries/en/"
	defaultTranslateBase  = "https://api.mymemory.translated.net/get"
)

type Provider struct {
	client         *http.Client
	dictionaryBase string
	translateBase  string
}

func NewProvider() *Provider {
	return &Provider{
		client:         &http.Client{Timeout: 6 * time.Second},
		dictionaryBase: defaultDictionaryBase,
		translateBase:  defaultTranslateBase,
	}
}

func NewProviderWithClient(client *http.Client, dictionaryBase, translateBase string) *Provider {
	if client == nil {
		client = &http.Client{Timeout: 6 * time.Second}
	}
	return &Provider{client: client, dictionaryBase: strings.TrimRight(dictionaryBase, "/") + "/", translateBase: translateBase}
}

func (p *Provider) Name() string { return "dictionaryapi+mymemory" }

func (p *Provider) Enrich(ctx context.Context, request enrich.Request) (model.EnrichmentResult, error) {
	if request.SourceLanguage != "en" || request.TranslationLanguage != "vi" {
		return model.EnrichmentResult{}, enrich.ErrUnsupportedPair
	}
	term := strings.TrimSpace(request.DisplayText)
	if term == "" {
		return model.EnrichmentResult{}, fmt.Errorf("%w: empty term", enrich.ErrUnavailable)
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
		return dictionaryEntry{}, fmt.Errorf("%w: dictionary status %d", enrich.ErrUnavailable, resp.StatusCode)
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
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil || len(payload) == 0 {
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
	return entry, nil
}

func (p *Provider) translate(ctx context.Context, text string) (string, error) {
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
		return "", fmt.Errorf("%w: translation status %d", enrich.ErrUnavailable, resp.StatusCode)
	}
	var payload struct {
		ResponseData struct {
			TranslatedText string `json:"translatedText"`
		} `json:"responseData"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return "", fmt.Errorf("%w: invalid translation response", enrich.ErrUnavailable)
	}
	translated := strings.TrimSpace(payload.ResponseData.TranslatedText)
	if translated == "" {
		return "", fmt.Errorf("%w: empty translation", enrich.ErrUnavailable)
	}
	return translated, nil
}

func stringPtr(value string) *string { return &value }

var _ enrich.Provider = (*Provider)(nil)
