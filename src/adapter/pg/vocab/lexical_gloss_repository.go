package vocab

import (
	"context"
	"encoding/json"
	"strings"

	"vade.dev/core/vocab/model"
	vocabrepo "vade.dev/core/vocab/repo"
)

const maxLexicalGlossRequests = 512

func (r *Repository) FindCachedGlosses(ctx context.Context, sourceLanguage, translationLanguage model.LanguageCode, requests []vocabrepo.LexicalGlossRequest) (map[string]vocabrepo.LexicalGloss, error) {
	out := make(map[string]vocabrepo.LexicalGloss)
	if len(requests) == 0 {
		return out, nil
	}
	if len(requests) > maxLexicalGlossRequests {
		requests = requests[:maxLexicalGlossRequests]
	}
	type requestRow struct {
		NormalizedText string `json:"normalized_text"`
		ItemType       string `json:"item_type"`
	}
	rows := make([]requestRow, 0, len(requests))
	seen := make(map[string]struct{}, len(requests))
	for _, request := range requests {
		normalized := strings.TrimSpace(request.NormalizedText)
		if normalized == "" || !request.ItemType.Valid() {
			continue
		}
		key := vocabrepo.LexicalGlossKey(request.ItemType, normalized)
		if _, exists := seen[key]; exists {
			continue
		}
		seen[key] = struct{}{}
		rows = append(rows, requestRow{NormalizedText: normalized, ItemType: string(request.ItemType)})
	}
	if len(rows) == 0 {
		return out, nil
	}
	payload, err := json.Marshal(rows)
	if err != nil {
		return nil, err
	}
	type resultRow struct {
		NormalizedText string
		ItemType       string
		Status         *string
		Meaning        *string
		Position       *int
		Metadata       []byte
		PartOfSpeech   *string
	}
	var cached []resultRow
	if err := r.db.WithContext(ctx).Raw(`
		WITH requested AS (
			SELECT normalized_text,item_type
			FROM jsonb_to_recordset(CAST(? AS jsonb)) AS x(normalized_text text,item_type text)
		)
		SELECT r.normalized_text,r.item_type,ve.status,
		       vm.meaning_text AS meaning,vm.position,vm.metadata,vm.part_of_speech
		FROM requested r
		JOIN vocab.vocabulary_items vi
		  ON vi.language_code=? AND vi.item_type=r.item_type AND vi.normalized_text=r.normalized_text
		LEFT JOIN vocab.vocabulary_enrichments ve
		  ON ve.vocabulary_item_id=vi.id AND ve.translation_language_code=?
		LEFT JOIN vocab.vocabulary_meanings vm
		  ON vm.vocabulary_item_id=vi.id AND vm.meaning_language_code=?
		ORDER BY r.item_type,r.normalized_text,vm.position,vm.id`, string(payload), sourceLanguage, translationLanguage, translationLanguage).Scan(&cached).Error; err != nil {
		return nil, err
	}
	for _, row := range cached {
		itemType := model.VocabularyItemType(strings.TrimSpace(row.ItemType))
		normalizedText := strings.TrimSpace(row.NormalizedText)
		if !itemType.Valid() || normalizedText == "" || row.Status == nil {
			// An item without a language-pair enrichment lifecycle is a true miss;
			// Reading may safely route it through synchronous PreviewSenses materialization.
			continue
		}
		key := vocabrepo.LexicalGlossKey(itemType, normalizedText)
		gloss, exists := out[key]
		if !exists {
			gloss = vocabrepo.LexicalGloss{
				NormalizedText: normalizedText,
				ItemType:       itemType,
				Status:         model.EnrichmentStatus(strings.TrimSpace(*row.Status)),
			}
		}
		if row.Meaning != nil && row.Position != nil {
			meaning := strings.TrimSpace(*row.Meaning)
			if meaning != "" {
				var evidence struct {
					Definition string `json:"definition_en"`
					Example    string `json:"example_en"`
				}
				_ = json.Unmarshal(row.Metadata, &evidence)
				partOfSpeech := ""
				if row.PartOfSpeech != nil {
					partOfSpeech = strings.TrimSpace(*row.PartOfSpeech)
				}
				gloss.Meanings = append(gloss.Meanings, vocabrepo.LexicalGlossMeaning{
					Meaning: meaning, DefinitionEN: evidence.Definition, ExampleEN: evidence.Example,
					PartOfSpeech: partOfSpeech, Position: *row.Position,
				})
				if gloss.Meaning == "" {
					gloss.Meaning = meaning
				}
			}
		}
		out[key] = gloss
	}
	return out, nil
}

var _ vocabrepo.LexicalGlossReader = (*Repository)(nil)
