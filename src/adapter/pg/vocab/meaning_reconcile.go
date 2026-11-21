package vocab

import (
	"encoding/json"
	"strings"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"vade.dev/core/vocab/model"
)

// meaningPositionShift parks the existing unverified meanings of an item above
// any real position while a new enrichment is written, so rows can move to new
// positions without tripping the (item, language, position) unique constraint.
const meaningPositionShift = 10000

type storedMeaning struct {
	ID           uuid.UUID
	Position     int
	MeaningText  string
	PartOfSpeech *string
	IsVerified   bool
	DefinitionEn string
}

// reconcileMeaningsTx writes an enrichment's meanings and returns the stored
// row ID for each (uuid.Nil when the meaning was skipped).
//
// Meanings are matched to existing rows by sense, not by position: first the
// same English definition and part of speech, then the same short meaning and
// part of speech. A matched row keeps its ID, so learner selections and study
// cards stay on the same sense when a re-enrichment reorders or retranslates
// it. Verified rows are never changed. Existing rows that match nothing are
// deleted, unless a study card uses them or a learner chose them, in which case
// they are kept after the new meanings.
func reconcileMeaningsTx(tx *gorm.DB, vocabularyItemID uuid.UUID, language model.LanguageCode, meanings []model.EnrichedMeaning) ([]uuid.UUID, error) {
	var existing []storedMeaning
	if err := tx.Raw(`
		SELECT id,position,meaning_text,part_of_speech,is_verified,COALESCE(btrim(metadata->>'definition_en'),'') AS definition_en
		FROM vocab.vocabulary_meanings
		WHERE vocabulary_item_id=? AND meaning_language_code=?
		ORDER BY position
		FOR UPDATE`, vocabularyItemID, language).Scan(&existing).Error; err != nil {
		return nil, err
	}
	verifiedAt := make(map[int]storedMeaning)
	open := make([]storedMeaning, 0, len(existing))
	taken := make(map[int]bool)
	for _, row := range existing {
		if row.IsVerified {
			verifiedAt[row.Position] = row
			taken[row.Position] = true
		} else {
			open = append(open, row)
		}
	}
	if len(open) > 0 {
		if err := tx.Exec(`UPDATE vocab.vocabulary_meanings SET position=position+? WHERE vocabulary_item_id=? AND meaning_language_code=? AND is_verified=false`, meaningPositionShift, vocabularyItemID, language).Error; err != nil {
			return nil, err
		}
	}

	used := make(map[uuid.UUID]bool, len(open))
	ids := make([]uuid.UUID, len(meanings))
	for index, m := range meanings {
		if verified, ok := verifiedAt[m.Position]; ok {
			// Editorial content wins; only an editorial result may refresh its synonyms.
			if m.IsVerified {
				ids[index] = verified.ID
			}
			continue
		}
		if taken[m.Position] {
			continue
		}
		metadata := "{}"
		if len(m.Metadata) > 0 {
			metadata = string(m.Metadata)
		}
		var stored struct{ ID uuid.UUID }
		if match, ok := matchStoredMeaning(open, used, m); ok {
			used[match.ID] = true
			if err := tx.Raw(`
				UPDATE vocab.vocabulary_meanings
				SET position=?,part_of_speech=?,meaning_text=?,definition_text=?,example_sentence=?,example_translation=?,
				    source_name=?,source_reference=?,is_verified=?,metadata=CAST(? AS jsonb),updated_at=now()
				WHERE id=?
				RETURNING id`, m.Position, m.PartOfSpeech, m.MeaningText, m.DefinitionText, m.ExampleSentence, m.ExampleTranslation,
				m.SourceName, m.SourceReference, m.IsVerified, metadata, match.ID).Scan(&stored).Error; err != nil {
				return nil, err
			}
		} else if err := tx.Raw(`
			INSERT INTO vocab.vocabulary_meanings
			  (vocabulary_item_id,meaning_language_code,part_of_speech,meaning_text,definition_text,example_sentence,example_translation,source_name,source_reference,position,is_verified,metadata)
			VALUES (?,?,?,?,?,?,?,?,?,?,?,CAST(? AS jsonb))
			RETURNING id`, vocabularyItemID, language, m.PartOfSpeech, m.MeaningText, m.DefinitionText, m.ExampleSentence, m.ExampleTranslation,
			m.SourceName, m.SourceReference, m.Position, m.IsVerified, metadata).Scan(&stored).Error; err != nil {
			return nil, err
		}
		taken[m.Position] = true
		ids[index] = stored.ID
	}

	next := 1
	for position := range taken {
		if position >= next {
			next = position + 1
		}
	}
	for _, row := range open {
		if used[row.ID] {
			continue
		}
		var keep bool
		if err := tx.Raw(`
			SELECT EXISTS (SELECT 1 FROM vocab.study_cards WHERE vocabulary_meaning_id=?)
			    OR EXISTS (SELECT 1 FROM vocab.user_vocabulary_meanings WHERE vocabulary_meaning_id=? AND selected AND selection_source='USER')`,
			row.ID, row.ID).Scan(&keep).Error; err != nil {
			return nil, err
		}
		if !keep {
			if err := tx.Exec(`DELETE FROM vocab.vocabulary_meanings WHERE id=?`, row.ID).Error; err != nil {
				return nil, err
			}
			continue
		}
		if err := tx.Exec(`UPDATE vocab.vocabulary_meanings SET position=?,updated_at=now() WHERE id=?`, next, row.ID).Error; err != nil {
			return nil, err
		}
		next++
	}
	return ids, nil
}

// matchStoredMeaning finds the unused existing row for the same sense.
func matchStoredMeaning(open []storedMeaning, used map[uuid.UUID]bool, m model.EnrichedMeaning) (storedMeaning, bool) {
	var evidence struct {
		Definition string `json:"definition_en"`
	}
	_ = json.Unmarshal(m.Metadata, &evidence)
	definition := senseText(evidence.Definition)
	partOfSpeech := senseText(stringValue(m.PartOfSpeech))
	if definition != "" {
		for _, row := range open {
			if !used[row.ID] && senseText(row.DefinitionEn) == definition && senseText(stringValue(row.PartOfSpeech)) == partOfSpeech {
				return row, true
			}
		}
	}
	meaning := senseText(m.MeaningText)
	for _, row := range open {
		if !used[row.ID] && senseText(row.MeaningText) == meaning && senseText(stringValue(row.PartOfSpeech)) == partOfSpeech {
			return row, true
		}
	}
	return storedMeaning{}, false
}

func senseText(value string) string {
	return strings.ToLower(strings.Join(strings.Fields(value), " "))
}

func stringValue(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}
