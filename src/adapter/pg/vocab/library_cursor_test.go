package vocab

import (
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
	vocabrepo "vade.dev/core/vocab/repo"
)

func TestLibraryCursorRoundTripsAndBindsFilterContract(t *testing.T) {
	now := time.Date(2026, 8, 10, 16, 0, 0, 0, time.UTC)
	row := libraryRow{ID: uuid.New(), LastSavedAt: now.Add(-time.Hour), NormalizedText: "resilient", DueAt: timePtr(now.Add(24 * time.Hour))}
	for _, sort := range []string{"recent", "alpha", "due"} {
		query := model.LibraryQuery{Query: " Resilient ", Status: "ACTIVE", LearningState: "", Sort: sort, Limit: 10, Now: now}
		raw, err := encodeLibraryCursor(query, row)
		if err != nil {
			t.Fatalf("sort=%s encode: %v", sort, err)
		}
		cursor, err := decodeLibraryCursor(raw, query)
		if err != nil {
			t.Fatalf("sort=%s decode: %v", sort, err)
		}
		if cursor.ID != row.ID || cursor.Sort != sort || !cursor.AsOf.Equal(now) {
			t.Fatalf("sort=%s cursor=%+v", sort, cursor)
		}
		changed := query
		changed.Query = "different"
		if _, err := decodeLibraryCursor(raw, changed); !errors.Is(err, vocabrepo.ErrInvalidLibraryCursor) {
			t.Fatalf("sort=%s changed-filter err=%v", sort, err)
		}
	}
}

func TestLibraryCursorRejectsMalformedToken(t *testing.T) {
	query := model.LibraryQuery{Status: "ACTIVE", Sort: "recent", Now: time.Now().UTC()}
	if _, err := decodeLibraryCursor("not-base64!", query); !errors.Is(err, vocabrepo.ErrInvalidLibraryCursor) {
		t.Fatalf("err=%v", err)
	}
}

func timePtr(value time.Time) *time.Time { return &value }
