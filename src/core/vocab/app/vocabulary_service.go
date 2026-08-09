package app

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
	"vade.dev/core/vocab/repo"
)

var ErrInvalidCapture = errors.New("invalid vocabulary capture")

const (
	DefaultVocabularyLimit = 20
	MaxVocabularyLimit     = 100
	MaxVocabularyTextBytes = 1024
	MaxCaptureContextBytes = 8192
	MaxCaptureURLBytes     = 4096
	MaxCaptureJSONBytes    = 16 * 1024
	MaxPersonalTextBytes   = 8 * 1024
)

type VocabularyService struct {
	repository repo.VocabularyRepository
}

func NewVocabularyService(repository repo.VocabularyRepository) *VocabularyService {
	return &VocabularyService{repository: repository}
}

func (s *VocabularyService) Capture(ctx context.Context, userID uuid.UUID, capture model.Capture) (model.CaptureResult, error) {
	if userID == uuid.Nil || capture.ClientCaptureID == uuid.Nil || !capture.SourceLanguage.Valid() || !capture.TranslationLanguage.Valid() {
		return model.CaptureResult{}, ErrInvalidCapture
	}

	capture.SourceLanguage = model.LanguageCode(strings.ToLower(strings.TrimSpace(string(capture.SourceLanguage))))
	capture.TranslationLanguage = model.LanguageCode(strings.ToLower(strings.TrimSpace(string(capture.TranslationLanguage))))
	capture.DisplayText = strings.TrimSpace(capture.DisplayText)
	capture.NormalizedText = NormalizeText(capture.DisplayText)
	if capture.DisplayText == "" || capture.NormalizedText == "" || len(capture.DisplayText) > MaxVocabularyTextBytes {
		return model.CaptureResult{}, ErrInvalidCapture
	}
	if tooLong(capture.CustomMeaning, MaxPersonalTextBytes) || tooLong(capture.PersonalNote, MaxPersonalTextBytes) ||
		tooLong(capture.PageURL, MaxCaptureURLBytes) || tooLong(capture.PageTitle, MaxCaptureContextBytes) ||
		tooLong(capture.ContextSentence, MaxCaptureContextBytes) || tooLong(capture.ContextBefore, MaxCaptureContextBytes) ||
		tooLong(capture.ContextAfter, MaxCaptureContextBytes) {
		return model.CaptureResult{}, ErrInvalidCapture
	}
	if capture.ItemType == "" {
		capture.ItemType = model.ItemTypeWord
	}
	if capture.SourceType == "" {
		capture.SourceType = model.SourceTypeManual
	}
	if !capture.ItemType.Valid() || !capture.SourceType.Valid() {
		return model.CaptureResult{}, ErrInvalidCapture
	}
	if capture.CapturedAt.IsZero() {
		capture.CapturedAt = time.Now().UTC()
	} else {
		capture.CapturedAt = capture.CapturedAt.UTC()
	}
	if len(capture.AnchorData) == 0 {
		capture.AnchorData = []byte("{}")
	}
	if len(capture.Metadata) == 0 {
		capture.Metadata = []byte("{}")
	}
	if len(capture.AnchorData) > MaxCaptureJSONBytes || len(capture.Metadata) > MaxCaptureJSONBytes ||
		!json.Valid(capture.AnchorData) || !json.Valid(capture.Metadata) {
		return model.CaptureResult{}, ErrInvalidCapture
	}
	if capture.CapturedAt.After(time.Now().UTC().Add(5 * time.Minute)) {
		return model.CaptureResult{}, ErrInvalidCapture
	}

	return s.repository.SaveCapture(ctx, userID, capture)
}

func (s *VocabularyService) List(ctx context.Context, userID uuid.UUID, limit int, encodedCursor string) (model.VocabularyPage, string, error) {
	if userID == uuid.Nil {
		return model.VocabularyPage{}, "", ErrInvalidCapture
	}
	if limit == 0 {
		limit = DefaultVocabularyLimit
	}
	if limit < 1 || limit > MaxVocabularyLimit {
		return model.VocabularyPage{}, "", fmt.Errorf("%w: invalid limit", ErrInvalidCapture)
	}

	cursor, err := DecodeCursor(encodedCursor)
	if err != nil {
		return model.VocabularyPage{}, "", fmt.Errorf("%w: invalid cursor", ErrInvalidCapture)
	}
	page, err := s.repository.ListUserVocabulary(ctx, userID, limit, cursor)
	if err != nil {
		return model.VocabularyPage{}, "", err
	}

	next := ""
	if page.NextCursor != nil {
		next, err = EncodeCursor(*page.NextCursor)
		if err != nil {
			return model.VocabularyPage{}, "", err
		}
	}
	return page, next, nil
}

func tooLong(value *string, limit int) bool {
	return value != nil && len(*value) > limit
}

func NormalizeText(value string) string {
	fields := strings.FieldsFunc(strings.TrimSpace(value), unicode.IsSpace)
	return strings.ToLower(strings.Join(fields, " "))
}

func EncodeCursor(cursor model.VocabularyCursor) (string, error) {
	payload, err := json.Marshal(struct {
		LastSavedAt time.Time `json:"t"`
		ID          uuid.UUID `json:"id"`
	}{cursor.LastSavedAt.UTC(), cursor.ID})
	if err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(payload), nil
}

func DecodeCursor(value string) (*model.VocabularyCursor, error) {
	if value == "" {
		return nil, nil
	}
	payload, err := base64.RawURLEncoding.DecodeString(value)
	if err != nil {
		return nil, err
	}
	var decoded struct {
		LastSavedAt time.Time `json:"t"`
		ID          uuid.UUID `json:"id"`
	}
	if err := json.Unmarshal(payload, &decoded); err != nil {
		return nil, err
	}
	if decoded.LastSavedAt.IsZero() || decoded.ID == uuid.Nil {
		return nil, errors.New("incomplete cursor")
	}
	return &model.VocabularyCursor{LastSavedAt: decoded.LastSavedAt.UTC(), ID: decoded.ID}, nil
}
