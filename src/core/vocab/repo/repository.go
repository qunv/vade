package repo

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
)

var (
	ErrUnsupportedLanguage = errors.New("unsupported language")
	ErrInvalidReference    = errors.New("invalid vocabulary reference")
)

type VocabularyRepository interface {
	SaveCapture(ctx context.Context, userID uuid.UUID, capture model.Capture) (model.CaptureResult, error)
	ListUserVocabulary(ctx context.Context, userID uuid.UUID, limit int, cursor *model.VocabularyCursor) (model.VocabularyPage, error)
}

type ClientRepository interface {
	Register(ctx context.Context, userID uuid.UUID, registration model.ClientRegistration) (model.ClientInstallation, error)
}
