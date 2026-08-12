package vocab

import (
	"context"
	"errors"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	"vade.dev/core/vocab/model"
	vocabrepo "vade.dev/core/vocab/repo"
)

func TestLibraryKeysetPaginationPreservesOrderAndTotal(t *testing.T) {
	dsn := os.Getenv("VOCAB_TEST_DSN")
	if dsn == "" {
		t.Skip("VOCAB_TEST_DSN is not set")
	}
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	repository := NewRepository(db)
	ctx := context.Background()
	userID := uuid.New()
	ensureIntegrationAuthUsers(t, db, userID)
	base := time.Date(2026, 8, 10, 12, 0, 0, 0, time.UTC)
	prefix := uuid.NewString()[:8]
	words := []string{"alpha-" + prefix, "beta-" + prefix, "gamma-" + prefix}
	itemIDs := make([]uuid.UUID, 0, len(words))
	for i, word := range words {
		result, err := repository.SaveCapture(ctx, userID, model.Capture{
			ClientCaptureID: uuid.New(), SourceLanguage: "en", TranslationLanguage: "vi", ItemType: model.ItemTypeWord,
			DisplayText: word, NormalizedText: word, SourceType: model.SourceTypeWeb,
			AnchorData: []byte(`{}`), Metadata: []byte(`{}`), CapturedAt: base.Add(time.Duration(i) * time.Minute),
		})
		if err != nil {
			t.Fatal(err)
		}
		itemIDs = append(itemIDs, result.VocabularyItemID)
	}
	defer func() {
		_ = db.Exec(`DELETE FROM vocab.user_vocabularies WHERE user_id=?`, userID).Error
		_ = db.Exec(`DELETE FROM vocab.srs_profiles WHERE user_id=?`, userID).Error
		for _, itemID := range itemIDs {
			_ = db.Exec(`DELETE FROM vocab.vocabulary_items WHERE id=?`, itemID).Error
		}
	}()

	query := model.LibraryQuery{Status: "ACTIVE", Sort: "recent", Limit: 2, Now: base.Add(time.Hour)}
	first, err := repository.SearchLibrary(ctx, userID, query)
	if err != nil {
		t.Fatal(err)
	}
	if first.Total != 3 || len(first.Items) != 2 || first.NextCursor == "" {
		t.Fatalf("first=%+v", first)
	}
	if first.Items[0].DisplayText != words[2] || first.Items[1].DisplayText != words[1] {
		t.Fatalf("first order=%q,%q", first.Items[0].DisplayText, first.Items[1].DisplayText)
	}
	query.Cursor = first.NextCursor
	second, err := repository.SearchLibrary(ctx, userID, query)
	if err != nil {
		t.Fatal(err)
	}
	if second.Total != 3 || len(second.Items) != 1 || second.NextCursor != "" || second.Items[0].DisplayText != words[0] {
		t.Fatalf("second=%+v", second)
	}

	query.Sort = "alpha"
	if _, err := repository.SearchLibrary(ctx, userID, query); !errors.Is(err, vocabrepo.ErrInvalidLibraryCursor) {
		t.Fatalf("cursor reused across sort err=%v", err)
	}

	for _, sort := range []string{"alpha", "due"} {
		cursor := ""
		seen := map[uuid.UUID]struct{}{}
		for pageNumber := 0; pageNumber < 4; pageNumber++ {
			page, err := repository.SearchLibrary(ctx, userID, model.LibraryQuery{Status: "ACTIVE", Sort: sort, Limit: 1, Cursor: cursor, Now: base.Add(time.Hour)})
			if err != nil {
				t.Fatalf("sort=%s page=%d: %v", sort, pageNumber+1, err)
			}
			if page.Total != 3 || len(page.Items) != 1 {
				t.Fatalf("sort=%s page=%d result=%+v", sort, pageNumber+1, page)
			}
			if _, duplicate := seen[page.Items[0].ID]; duplicate {
				t.Fatalf("sort=%s duplicate=%s", sort, page.Items[0].ID)
			}
			seen[page.Items[0].ID] = struct{}{}
			cursor = page.NextCursor
			if cursor == "" {
				break
			}
		}
		if len(seen) != 3 || cursor != "" {
			t.Fatalf("sort=%s seen=%d cursor=%q", sort, len(seen), cursor)
		}
	}

	search, err := repository.SearchLibrary(ctx, userID, model.LibraryQuery{Query: fmt.Sprintf("beta-%s", prefix), Status: "ACTIVE", Sort: "recent", Limit: 10, Now: base.Add(time.Hour)})
	if err != nil || search.Total != 1 || len(search.Items) != 1 || search.Items[0].DisplayText != words[1] {
		t.Fatalf("search=%+v err=%v", search, err)
	}
}
