package vocab

import (
	"context"
	"strings"
	"time"

	"github.com/google/uuid"
	readingprovider "vade.dev/core/reading/provider"
)

type readingExpressionStateRow struct {
	NormalizedText   string
	UserVocabularyID uuid.UUID
	ScheduleState    *string
	IntroducedAt     *time.Time
}

const readingExpressionStatesSQL = `
	SELECT
		vi.normalized_text,
		uv.id AS user_vocabulary_id,
		rs.state AS schedule_state,
		rs.introduced_at
	FROM vocab.user_vocabularies uv
	JOIN vocab.vocabulary_items vi ON vi.id = uv.vocabulary_item_id
	LEFT JOIN LATERAL (
		SELECT schedule.state, schedule.introduced_at
		FROM vocab.study_cards sc
		LEFT JOIN vocab.user_vocabulary_meanings mapped
		  ON mapped.user_vocabulary_id = sc.user_vocabulary_id
		 AND mapped.vocabulary_meaning_id = sc.vocabulary_meaning_id
		LEFT JOIN vocab.review_schedules schedule
		  ON schedule.card_id = sc.id
		 AND schedule.user_id = uv.user_id
		WHERE sc.user_vocabulary_id = uv.id
		  AND sc.user_id = uv.user_id
		  AND sc.card_type = 'RECALL_MEANING'
		ORDER BY (COALESCE(mapped.selected, false) AND COALESCE(mapped.is_primary, false)) DESC,
		         COALESCE(mapped.selected, false) DESC, sc.enabled DESC,
		         (sc.vocabulary_meaning_id IS NULL) DESC, sc.created_at ASC, sc.id ASC
		LIMIT 1
	) rs ON TRUE
	WHERE uv.user_id = ?
	  AND uv.status = 'ACTIVE'
	  AND vi.language_code = ?
	  AND uv.translation_language_code = ?
	  AND vi.normalized_text IN ?`

func (r *Repository) LookupExpressionStates(
	ctx context.Context,
	userID uuid.UUID,
	sourceLanguage string,
	translationLanguage string,
	normalizedTerms []string,
) (map[string]readingprovider.LearnerExpressionState, error) {
	out := make(map[string]readingprovider.LearnerExpressionState, len(normalizedTerms))
	if r == nil || r.db == nil || userID == uuid.Nil || len(normalizedTerms) == 0 {
		return out, nil
	}
	var rows []readingExpressionStateRow
	err := r.db.WithContext(ctx).Raw(readingExpressionStatesSQL,
		userID,
		strings.ToLower(strings.TrimSpace(sourceLanguage)),
		strings.ToLower(strings.TrimSpace(translationLanguage)),
		normalizedTerms,
	).Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		term := strings.ToLower(strings.Join(strings.Fields(strings.TrimSpace(row.NormalizedText)), " "))
		if term == "" || row.UserVocabularyID == uuid.Nil {
			continue
		}
		state := ""
		if row.ScheduleState != nil {
			state = strings.ToUpper(strings.TrimSpace(*row.ScheduleState))
		}
		out[term] = readingprovider.LearnerExpressionState{
			UserVocabularyID: row.UserVocabularyID,
			ScheduleState:    state,
			Introduced:       row.IntroducedAt != nil,
		}
	}
	return out, nil
}
