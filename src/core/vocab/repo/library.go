package repo

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
)

var (
	ErrLibraryConflict      = errors.New("library item version conflict")
	ErrInvalidLibraryCursor = errors.New("invalid library cursor")
)

type LibraryRepository interface {
	SearchLibrary(ctx context.Context, userID uuid.UUID, query model.LibraryQuery) (model.LibraryPage, error)
	UpdateLibraryItem(ctx context.Context, userID, userVocabularyID uuid.UUID, update model.LibraryUpdate) (model.LibraryItem, error)
}
