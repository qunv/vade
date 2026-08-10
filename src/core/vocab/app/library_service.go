package app

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
	"vade.dev/core/vocab/repo"
)

var ErrInvalidLibraryRequest = errors.New("invalid library request")

const (
	DefaultLibraryLimit = 50
	MaxLibraryLimit     = 100
	MaxLibraryQuery     = 256
	MaxLibraryCursor    = 2048
	MaxLibraryTags      = 20
	MaxTagBytes         = 40
)

type LibraryService struct{ repository repo.LibraryRepository }

func NewLibraryService(repository repo.LibraryRepository) *LibraryService {
	return &LibraryService{repository: repository}
}

func (s *LibraryService) Search(ctx context.Context, userID uuid.UUID, query model.LibraryQuery) (model.LibraryPage, error) {
	if userID == uuid.Nil {
		return model.LibraryPage{}, ErrInvalidLibraryRequest
	}
	query.Query = strings.TrimSpace(query.Query)
	query.Status = strings.ToUpper(strings.TrimSpace(query.Status))
	query.LearningState = strings.ToUpper(strings.TrimSpace(query.LearningState))
	query.Sort = strings.ToLower(strings.TrimSpace(query.Sort))
	query.Tag = strings.TrimSpace(query.Tag)
	query.Cursor = strings.TrimSpace(query.Cursor)
	if query.Status == "" {
		query.Status = "ACTIVE"
	}
	if query.Sort == "" {
		query.Sort = "recent"
	}
	if query.Limit == 0 {
		query.Limit = DefaultLibraryLimit
	}
	if query.Now.IsZero() {
		query.Now = time.Now().UTC()
	} else {
		query.Now = query.Now.UTC()
	}
	if len(query.Query) > MaxLibraryQuery || len(query.Cursor) > MaxLibraryCursor || query.Limit < 1 || query.Limit > MaxLibraryLimit || query.Offset < 0 || (query.Cursor != "" && query.Offset != 0) || !validLibraryStatus(query.Status) || !validLibraryState(query.LearningState) || !validLibrarySort(query.Sort) {
		return model.LibraryPage{}, ErrInvalidLibraryRequest
	}
	page, err := s.repository.SearchLibrary(ctx, userID, query)
	if errors.Is(err, repo.ErrInvalidLibraryCursor) {
		return model.LibraryPage{}, ErrInvalidLibraryRequest
	}
	return page, err
}

func (s *LibraryService) Update(ctx context.Context, userID, userVocabularyID uuid.UUID, update model.LibraryUpdate) (model.LibraryItem, error) {
	if userID == uuid.Nil || userVocabularyID == uuid.Nil || update.Version < 1 || (update.CustomMeaning == nil && update.PersonalNote == nil && update.Favorite == nil && update.Status == nil && update.Tags == nil) {
		return model.LibraryItem{}, ErrInvalidLibraryRequest
	}
	if update.CustomMeaning != nil {
		v := strings.TrimSpace(*update.CustomMeaning)
		if len(v) > MaxPersonalTextBytes {
			return model.LibraryItem{}, ErrInvalidLibraryRequest
		}
		update.CustomMeaning = &v
	}
	if update.PersonalNote != nil {
		v := strings.TrimSpace(*update.PersonalNote)
		if len(v) > MaxPersonalTextBytes {
			return model.LibraryItem{}, ErrInvalidLibraryRequest
		}
		update.PersonalNote = &v
	}
	if update.Status != nil {
		v := strings.ToUpper(strings.TrimSpace(*update.Status))
		if v != "ACTIVE" && v != "ARCHIVED" {
			return model.LibraryItem{}, ErrInvalidLibraryRequest
		}
		update.Status = &v
	}
	if update.Tags != nil {
		normalized, err := normalizeTags(*update.Tags)
		if err != nil {
			return model.LibraryItem{}, err
		}
		update.Tags = &normalized
	}
	return s.repository.UpdateLibraryItem(ctx, userID, userVocabularyID, update)
}

func normalizeTags(tags []string) ([]string, error) {
	if len(tags) > MaxLibraryTags {
		return nil, ErrInvalidLibraryRequest
	}
	seen := map[string]struct{}{}
	out := make([]string, 0, len(tags))
	for _, raw := range tags {
		name := strings.TrimSpace(raw)
		key := strings.ToLower(name)
		if name == "" {
			continue
		}
		if len(name) > MaxTagBytes {
			return nil, ErrInvalidLibraryRequest
		}
		if _, ok := seen[key]; ok {
			continue
		}
		seen[key] = struct{}{}
		out = append(out, name)
	}
	return out, nil
}
func validLibraryStatus(v string) bool { return v == "ACTIVE" || v == "ARCHIVED" || v == "ALL" }
func validLibraryState(v string) bool {
	switch v {
	case "", "NEW", "DUE", "LEARNING", "DIFFICULT", "MATURE":
		return true
	}
	return false
}
func validLibrarySort(v string) bool { return v == "recent" || v == "alpha" || v == "due" }
