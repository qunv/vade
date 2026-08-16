package cnbc

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestProviderParsesCNBCRSSAndSanitizesSummary(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/rss+xml")
		fmt.Fprint(w, `<?xml version="1.0"?><rss><channel><item><title>Markets &amp; AI</title><link>https://www.cnbc.com/2026/08/15/example.html</link><description><![CDATA[<p>Stocks <strong>rebound</strong> as investors reassess the outlook.</p>]]></description><pubDate>Sat, 15 Aug 2026 09:30:00 +0000</pubDate><guid>cnbc-123</guid><author>CNBC Staff</author><category>Artificial Intelligence</category><category>Markets &amp; Investing</category><category>artificial intelligence</category></item><item><title>Unsafe host</title><link>https://example.com/story</link><description>skip</description><pubDate>Sat, 15 Aug 2026 09:00:00 +0000</pubDate></item></channel></rss>`)
	}))
	defer server.Close()

	provider := NewProvider(Config{FeedURL: server.URL, Timeout: time.Second})
	items, err := provider.Fetch(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(items) != 1 {
		t.Fatalf("items=%d", len(items))
	}
	if items[0].SourceID != "cnbc" || items[0].SourceArticleID != "cnbc-123" || items[0].Publisher != "CNBC" || items[0].Language != "en" || items[0].CanonicalURL != "https://www.cnbc.com/2026/08/15/example.html" || items[0].Title != "Markets & AI" || items[0].Summary != "Stocks rebound as investors reassess the outlook." || items[0].Author != "CNBC Staff" {
		t.Fatalf("item=%+v", items[0])
	}
	if len(items[0].Categories) != 2 || items[0].Categories[0] != "Artificial Intelligence" || items[0].Categories[1] != "Markets & Investing" {
		t.Fatalf("categories=%v", items[0].Categories)
	}
	if items[0].PublishedAt != time.Date(2026, 8, 15, 9, 30, 0, 0, time.UTC) {
		t.Fatalf("published=%s", items[0].PublishedAt)
	}
}
