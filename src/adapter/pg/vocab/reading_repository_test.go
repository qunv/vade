package vocab

import (
	"strings"
	"testing"
)

func TestReadingExpressionLookupContractIsActiveExactAndPairScoped(t *testing.T) {
	for _, required := range []string{
		"uv.status = 'ACTIVE'",
		"vi.language_code = ?",
		"uv.translation_language_code = ?",
		"vi.normalized_text IN ?",
		"sc.card_type = 'RECALL_MEANING'",
		"schedule.introduced_at",
	} {
		if !strings.Contains(readingExpressionStatesSQL, required) {
			t.Fatalf("reading expression lookup lost required contract %q:\n%s", required, readingExpressionStatesSQL)
		}
	}
	for _, forbidden := range []string{"LIMIT ? OFFSET ?", "uv.status != 'ARCHIVED'"} {
		if strings.Contains(readingExpressionStatesSQL, forbidden) {
			t.Fatalf("reading expression lookup contains ambiguous/paginated clause %q", forbidden)
		}
	}
}
