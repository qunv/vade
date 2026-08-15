package vocab

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"vade.dev/core/vocab/model"
	vocabrepo "vade.dev/core/vocab/repo"
)

type libraryRow struct {
	Total               int
	ID                  uuid.UUID
	VocabularyItemID    uuid.UUID
	DisplayText         string
	NormalizedText      string
	SourceLanguage      string
	TranslationLanguage string
	ItemType            string
	Phonetic            *string
	PrimaryMeaning      *string
	PartOfSpeech        *string
	EnrichmentStatus    *string
	CustomMeaning       *string
	PersonalNote        *string
	SaveCount           int
	LastSavedAt         time.Time
	CardID              *uuid.UUID
	DueAt               *time.Time
	ScheduleVersion     *int64
	ReviewState         *string
	IntroducedAt        *time.Time
	Lapses              int
	ScheduledDays       int
	Favorite            bool
	Version             int64
	ArchivedAt          *time.Time
	TagList             *string
}

func (r *Repository) SearchLibrary(ctx context.Context, userID uuid.UUID, query model.LibraryQuery) (model.LibraryPage, error) {
	cursor, err := decodeLibraryCursor(query.Cursor, query)
	if err != nil {
		return model.LibraryPage{}, err
	}
	if cursor != nil {
		query.Now = cursor.AsOf
	}

	where := []string{"uv.user_id = ?"}
	args := []any{userID}
	if query.ID != nil {
		where = append(where, "uv.id = ?")
		args = append(args, *query.ID)
	}
	if query.Status != "ALL" {
		where = append(where, "uv.status = ?")
		args = append(args, query.Status)
	}
	if query.FavoriteOnly {
		where = append(where, "uv.favorite = true")
	}
	if query.Tag != "" {
		where = append(where, `EXISTS (SELECT 1 FROM vocab.user_vocabulary_tags uvt JOIN vocab.tags t ON t.id=uvt.tag_id WHERE uvt.user_vocabulary_id=uv.id AND t.user_id=uv.user_id AND t.normalized_name=lower(?))`)
		args = append(args, query.Tag)
	}
	if query.Query != "" {
		like := "%" + strings.ToLower(query.Query) + "%"
		where = append(where, `(lower(vi.display_text) LIKE ? OR lower(vi.normalized_text) LIKE ? OR lower(uv.custom_meaning) LIKE ? OR lower(uv.personal_note) LIKE ? OR EXISTS (SELECT 1 FROM vocab.vocabulary_meanings svm WHERE svm.vocabulary_item_id=vi.id AND svm.meaning_language_code=uv.translation_language_code AND lower(svm.meaning_text) LIKE ?))`)
		args = append(args, like, like, like, like, like)
	}
	switch query.LearningState {
	case "NEW":
		where = append(where, "rs.introduced_at IS NULL")
	case "DUE":
		where = append(where, "rs.introduced_at IS NOT NULL AND rs.due_at <= ?")
		args = append(args, query.Now.UTC())
	case "DIFFICULT":
		where = append(where, "rs.introduced_at IS NOT NULL AND COALESCE(rs.lapses,0) >= 3")
	case "MATURE":
		where = append(where, "rs.introduced_at IS NOT NULL AND COALESCE(rs.lapses,0) < 3 AND COALESCE(rs.scheduled_days,0) >= 21")
	case "LEARNING":
		where = append(where, "rs.introduced_at IS NOT NULL AND rs.due_at > ? AND COALESCE(rs.lapses,0) < 3 AND COALESCE(rs.scheduled_days,0) < 21")
		args = append(args, query.Now.UTC())
	}

	baseWhere := strings.Join(where, " AND ")
	var total int
	countSQL := fmt.Sprintf(`
		SELECT count(*)
		FROM vocab.user_vocabularies uv
		JOIN vocab.vocabulary_items vi ON vi.id=uv.vocabulary_item_id
		WHERE %s`, baseWhere)
	countArgs := args
	if query.LearningState != "" {
		countSQL = fmt.Sprintf(`
			SELECT count(*)
			FROM vocab.user_vocabularies uv
			JOIN vocab.vocabulary_items vi ON vi.id=uv.vocabulary_item_id
			LEFT JOIN LATERAL (
			  SELECT candidate.id,candidate.vocabulary_meaning_id
			  FROM vocab.study_cards candidate
			  LEFT JOIN vocab.user_vocabulary_meanings mapped ON mapped.user_vocabulary_id=candidate.user_vocabulary_id AND mapped.vocabulary_meaning_id=candidate.vocabulary_meaning_id
			  WHERE candidate.user_vocabulary_id=uv.id AND candidate.user_id=uv.user_id AND candidate.card_type=?
			  ORDER BY (COALESCE(mapped.selected,false) AND COALESCE(mapped.is_primary,false)) DESC,COALESCE(mapped.selected,false) DESC,candidate.enabled DESC,(candidate.vocabulary_meaning_id IS NULL) DESC,candidate.created_at,candidate.id
			  LIMIT 1
			) sc ON true
			LEFT JOIN vocab.review_schedules rs ON rs.card_id=sc.id AND rs.user_id=uv.user_id
			WHERE %s`, baseWhere)
		countArgs = append([]any{model.CardTypeRecallMeaning}, args...)
	}
	if err := r.db.WithContext(ctx).Raw(countSQL, countArgs...).Scan(&total).Error; err != nil {
		return model.LibraryPage{}, err
	}

	order := "uv.last_saved_at DESC, uv.id DESC"
	switch query.Sort {
	case "alpha":
		order = "vi.normalized_text, uv.id"
	case "due":
		order = "CASE WHEN rs.introduced_at IS NULL THEN 1 ELSE 0 END, COALESCE(rs.due_at, TIMESTAMPTZ '9999-12-31 23:59:59+00'), uv.last_saved_at DESC, uv.id DESC"
	}

	dataWhere := append([]string(nil), where...)
	dataArgs := append([]any(nil), args...)
	cursorPredicate, cursorArgs, err := libraryCursorPredicate(cursor)
	if err != nil {
		return model.LibraryPage{}, err
	}
	if cursorPredicate != "" {
		dataWhere = append(dataWhere, cursorPredicate)
		dataArgs = append(dataArgs, cursorArgs...)
	}

	pagination := "LIMIT ?"
	dataArgs = append(dataArgs, query.Limit+1)
	if cursor == nil {
		pagination += " OFFSET ?"
		dataArgs = append(dataArgs, query.Offset)
	}
	dataSQL := fmt.Sprintf(`
		SELECT uv.id,uv.vocabulary_item_id,vi.display_text,vi.normalized_text,
		 vi.language_code AS source_language,uv.translation_language_code AS translation_language,vi.item_type,vi.phonetic,
		 primary_meaning.meaning_text AS primary_meaning,primary_meaning.part_of_speech,ve.status AS enrichment_status,
		 uv.custom_meaning,uv.personal_note,uv.save_count,uv.last_saved_at,sc.id AS card_id,rs.due_at,
		 rs.version AS schedule_version,rs.state AS review_state,rs.introduced_at,COALESCE(rs.lapses,0) AS lapses,
		 COALESCE(rs.scheduled_days,0) AS scheduled_days,uv.favorite,uv.version,uv.archived_at,tags.tag_list
		FROM vocab.user_vocabularies uv JOIN vocab.vocabulary_items vi ON vi.id=uv.vocabulary_item_id
		LEFT JOIN LATERAL (
		  SELECT candidate.id,candidate.vocabulary_meaning_id
		  FROM vocab.study_cards candidate
		  LEFT JOIN vocab.user_vocabulary_meanings mapped ON mapped.user_vocabulary_id=candidate.user_vocabulary_id AND mapped.vocabulary_meaning_id=candidate.vocabulary_meaning_id
		  WHERE candidate.user_vocabulary_id=uv.id AND candidate.user_id=uv.user_id AND candidate.card_type=?
		  ORDER BY (COALESCE(mapped.selected,false) AND COALESCE(mapped.is_primary,false)) DESC,COALESCE(mapped.selected,false) DESC,candidate.enabled DESC,(candidate.vocabulary_meaning_id IS NULL) DESC,candidate.created_at,candidate.id
		  LIMIT 1
		) sc ON true
		LEFT JOIN vocab.review_schedules rs ON rs.card_id=sc.id AND rs.user_id=uv.user_id
		LEFT JOIN vocab.vocabulary_enrichments ve ON ve.vocabulary_item_id=vi.id AND ve.translation_language_code=uv.translation_language_code
		LEFT JOIN LATERAL (SELECT vm.meaning_text,vm.part_of_speech FROM vocab.vocabulary_meanings vm LEFT JOIN vocab.user_vocabulary_meanings uvm ON uvm.vocabulary_meaning_id=vm.id AND uvm.user_vocabulary_id=uv.id WHERE vm.vocabulary_item_id=vi.id AND vm.meaning_language_code=uv.translation_language_code ORDER BY (COALESCE(uvm.selected,false) AND COALESCE(uvm.is_primary,false)) DESC,COALESCE(uvm.selected,false) DESC,vm.position,vm.id LIMIT 1) primary_meaning ON true
		LEFT JOIN LATERAL (SELECT string_agg(t.name,E'\x1f' ORDER BY t.normalized_name) AS tag_list FROM vocab.user_vocabulary_tags uvt JOIN vocab.tags t ON t.id=uvt.tag_id WHERE uvt.user_vocabulary_id=uv.id AND t.user_id=uv.user_id) tags ON true
		WHERE %s ORDER BY %s %s`, strings.Join(dataWhere, " AND "), order, pagination)
	dataArgs = append([]any{model.CardTypeRecallMeaning}, dataArgs...)
	var rows []libraryRow
	if err := r.db.WithContext(ctx).Raw(dataSQL, dataArgs...).Scan(&rows).Error; err != nil {
		return model.LibraryPage{}, err
	}

	hasMore := len(rows) > query.Limit
	if hasMore {
		rows = rows[:query.Limit]
	}
	page := model.LibraryPage{Items: make([]model.LibraryItem, 0, len(rows)), Total: total}
	for _, row := range rows {
		page.Items = append(page.Items, libraryItemFromRow(row, query.Now))
	}
	if hasMore && len(rows) > 0 {
		page.NextCursor, err = encodeLibraryCursor(query, rows[len(rows)-1])
		if err != nil {
			return model.LibraryPage{}, err
		}
	}
	return page, nil
}

func (r *Repository) UpdateLibraryItem(ctx context.Context, userID, userVocabularyID uuid.UUID, update model.LibraryUpdate) (model.LibraryItem, error) {
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		customSet := update.CustomMeaning != nil
		customValue := ""
		if customSet {
			customValue = *update.CustomMeaning
		}
		noteSet := update.PersonalNote != nil
		noteValue := ""
		if noteSet {
			noteValue = *update.PersonalNote
		}
		favoriteSet := update.Favorite != nil
		favoriteValue := false
		if favoriteSet {
			favoriteValue = *update.Favorite
		}
		statusSet := update.Status != nil
		statusValue := ""
		if statusSet {
			statusValue = *update.Status
		}
		result := tx.Exec(`UPDATE vocab.user_vocabularies SET custom_meaning=CASE WHEN ? THEN NULLIF(?,'') ELSE custom_meaning END, personal_note=CASE WHEN ? THEN NULLIF(?,'') ELSE personal_note END, favorite=CASE WHEN ? THEN ? ELSE favorite END, status=CASE WHEN ? THEN ? ELSE status END, archived_at=CASE WHEN ? AND ?='ARCHIVED' THEN now() WHEN ? AND ?='ACTIVE' THEN NULL ELSE archived_at END, version=version+1,updated_at=now() WHERE id=? AND user_id=? AND version=?`, customSet, customValue, noteSet, noteValue, favoriteSet, favoriteValue, statusSet, statusValue, statusSet, statusValue, statusSet, statusValue, userVocabularyID, userID, update.Version)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			var count int64
			if err := tx.Table("vocab.user_vocabularies").Where("id=? AND user_id=?", userVocabularyID, userID).Count(&count).Error; err != nil {
				return err
			}
			if count == 0 {
				return vocabrepo.ErrVocabularyNotFound
			}
			return vocabrepo.ErrLibraryConflict
		}
		if update.Tags != nil {
			if err := tx.Exec(`DELETE FROM vocab.user_vocabulary_tags WHERE user_vocabulary_id=?`, userVocabularyID).Error; err != nil {
				return err
			}
			for _, name := range *update.Tags {
				normalized := strings.ToLower(strings.TrimSpace(name))
				var tag struct{ ID uuid.UUID }
				if err := tx.Raw(`INSERT INTO vocab.tags(user_id,name,normalized_name) VALUES (?,?,?) ON CONFLICT(user_id,normalized_name) DO UPDATE SET name=EXCLUDED.name,updated_at=now() RETURNING id`, userID, name, normalized).Scan(&tag).Error; err != nil {
					return err
				}
				if err := tx.Exec(`INSERT INTO vocab.user_vocabulary_tags(user_vocabulary_id,tag_id) VALUES (?,?) ON CONFLICT DO NOTHING`, userVocabularyID, tag.ID).Error; err != nil {
					return err
				}
			}
		}
		return nil
	})
	if err != nil {
		return model.LibraryItem{}, err
	}
	return r.loadLibraryItem(ctx, userID, userVocabularyID, time.Now().UTC())
}

func (r *Repository) loadLibraryItem(ctx context.Context, userID, id uuid.UUID, now time.Time) (model.LibraryItem, error) {
	page, err := r.SearchLibrary(ctx, userID, model.LibraryQuery{ID: &id, Status: "ALL", Limit: 1, Sort: "recent", Now: now})
	if err != nil {
		return model.LibraryItem{}, err
	}
	for _, item := range page.Items {
		if item.ID == id {
			return item, nil
		}
	}
	return model.LibraryItem{}, vocabrepo.ErrVocabularyNotFound
}

func libraryItemFromRow(row libraryRow, now time.Time) model.LibraryItem {
	state := "LEARNING"
	if row.IntroducedAt == nil {
		state = "NEW"
	} else if row.DueAt != nil && !row.DueAt.After(now) {
		state = "DUE"
	} else if row.Lapses >= 3 {
		state = "DIFFICULT"
	} else if row.ScheduledDays >= 21 {
		state = "MATURE"
	}
	tags := []string{}
	if row.TagList != nil && *row.TagList != "" {
		tags = strings.Split(*row.TagList, "\x1f")
	}
	uv := model.UserVocabulary{ID: row.ID, VocabularyItemID: row.VocabularyItemID, DisplayText: row.DisplayText, NormalizedText: row.NormalizedText, SourceLanguage: model.LanguageCode(row.SourceLanguage), TranslationLanguage: model.LanguageCode(row.TranslationLanguage), ItemType: model.VocabularyItemType(row.ItemType), Phonetic: row.Phonetic, PrimaryMeaning: row.PrimaryMeaning, PartOfSpeech: row.PartOfSpeech, EnrichmentStatus: enrichmentStatusOrPending(row.EnrichmentStatus), CustomMeaning: row.CustomMeaning, PersonalNote: row.PersonalNote, SaveCount: row.SaveCount, LastSavedAt: row.LastSavedAt.UTC(), CardID: row.CardID, DueAt: utcTimePtr(row.DueAt), ScheduleVersion: row.ScheduleVersion, LearningState: state, IntroducedAt: utcTimePtr(row.IntroducedAt)}
	return model.LibraryItem{UserVocabulary: uv, Favorite: row.Favorite, Version: row.Version, Tags: tags, Lapses: row.Lapses, ScheduledDays: row.ScheduledDays, SemanticState: state, ArchivedAt: utcTimePtr(row.ArchivedAt)}
}

var _ vocabrepo.LibraryRepository = (*Repository)(nil)
