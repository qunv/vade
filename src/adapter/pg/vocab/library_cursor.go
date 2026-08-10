package vocab

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
	vocabrepo "vade.dev/core/vocab/repo"
)

const libraryCursorVersion = 1

var libraryDueInfinity = time.Date(9999, 12, 31, 23, 59, 59, 0, time.UTC)

type libraryCursor struct {
	Version        int       `json:"v"`
	Sort           string    `json:"s"`
	Fingerprint    string    `json:"f"`
	AsOf           time.Time `json:"a"`
	ID             uuid.UUID `json:"id"`
	LastSavedAt    time.Time `json:"saved"`
	NormalizedText string    `json:"text,omitempty"`
	DueBucket      int       `json:"bucket,omitempty"`
	DueAt          time.Time `json:"due,omitempty"`
}

func decodeLibraryCursor(raw string, query model.LibraryQuery) (*libraryCursor, error) {
	if raw == "" {
		return nil, nil
	}
	body, err := base64.RawURLEncoding.DecodeString(raw)
	if err != nil {
		return nil, vocabrepo.ErrInvalidLibraryCursor
	}
	var cursor libraryCursor
	decoder := json.NewDecoder(strings.NewReader(string(body)))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&cursor); err != nil || cursor.Version != libraryCursorVersion || cursor.ID == uuid.Nil || cursor.AsOf.IsZero() || cursor.Sort != query.Sort || cursor.Fingerprint != libraryQueryFingerprint(query) {
		return nil, vocabrepo.ErrInvalidLibraryCursor
	}
	switch cursor.Sort {
	case "recent":
		if cursor.LastSavedAt.IsZero() {
			return nil, vocabrepo.ErrInvalidLibraryCursor
		}
	case "alpha":
		if cursor.NormalizedText == "" {
			return nil, vocabrepo.ErrInvalidLibraryCursor
		}
	case "due":
		if cursor.LastSavedAt.IsZero() || cursor.DueAt.IsZero() || (cursor.DueBucket != 0 && cursor.DueBucket != 1) {
			return nil, vocabrepo.ErrInvalidLibraryCursor
		}
	default:
		return nil, vocabrepo.ErrInvalidLibraryCursor
	}
	cursor.AsOf = cursor.AsOf.UTC()
	cursor.LastSavedAt = cursor.LastSavedAt.UTC()
	cursor.DueAt = cursor.DueAt.UTC()
	return &cursor, nil
}

func encodeLibraryCursor(query model.LibraryQuery, row libraryRow) (string, error) {
	cursor := libraryCursor{
		Version:        libraryCursorVersion,
		Sort:           query.Sort,
		Fingerprint:    libraryQueryFingerprint(query),
		AsOf:           query.Now.UTC(),
		ID:             row.ID,
		LastSavedAt:    row.LastSavedAt.UTC(),
		NormalizedText: row.NormalizedText,
		DueAt:          libraryCursorDueAt(row.DueAt),
	}
	if row.IntroducedAt == nil {
		cursor.DueBucket = 1
	}
	body, err := json.Marshal(cursor)
	if err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(body), nil
}

func libraryCursorPredicate(cursor *libraryCursor) (string, []any, error) {
	if cursor == nil {
		return "", nil, nil
	}
	switch cursor.Sort {
	case "recent":
		return `(uv.last_saved_at < ? OR (uv.last_saved_at = ? AND uv.id < ?))`, []any{cursor.LastSavedAt, cursor.LastSavedAt, cursor.ID}, nil
	case "alpha":
		return `(vi.normalized_text > ? OR (vi.normalized_text = ? AND uv.id > ?))`, []any{cursor.NormalizedText, cursor.NormalizedText, cursor.ID}, nil
	case "due":
		bucket := `CASE WHEN rs.introduced_at IS NULL THEN 1 ELSE 0 END`
		due := `COALESCE(rs.due_at, TIMESTAMPTZ '9999-12-31 23:59:59+00')`
		return fmt.Sprintf(`(%[1]s > ? OR (%[1]s = ? AND (%[2]s > ? OR (%[2]s = ? AND (uv.last_saved_at < ? OR (uv.last_saved_at = ? AND uv.id < ?))))))`, bucket, due), []any{cursor.DueBucket, cursor.DueBucket, cursor.DueAt, cursor.DueAt, cursor.LastSavedAt, cursor.LastSavedAt, cursor.ID}, nil
	default:
		return "", nil, vocabrepo.ErrInvalidLibraryCursor
	}
}

func libraryQueryFingerprint(query model.LibraryQuery) string {
	canonical := strings.Join([]string{
		strings.ToLower(strings.TrimSpace(query.Query)),
		query.Status,
		query.LearningState,
		strconv.FormatBool(query.FavoriteOnly),
		strings.ToLower(strings.TrimSpace(query.Tag)),
		query.Sort,
	}, "\x1f")
	sum := sha256.Sum256([]byte(canonical))
	return hex.EncodeToString(sum[:16])
}

func libraryCursorDueAt(value *time.Time) time.Time {
	if value == nil {
		return libraryDueInfinity
	}
	return value.UTC()
}
