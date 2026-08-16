package rss

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestProviderParsesConfiguredRSSWithBoundedProvenance(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/xml; charset=utf-8")
		fmt.Fprint(w, `<?xml version="1.0"?><rss><channel>
<item><guid>wire-42</guid><title>AI &amp; markets</title><link>https://news.example.com/story#fragment</link><description><![CDATA[<p>Companies ramp up investment while margins remain under pressure.</p>]]></description><pubDate>Sun, 16 Aug 2026 07:30:00 +0000</pubDate><category>Technology</category><category>technology</category></item>
<item><title>Unsafe</title><link>https://attacker.example/story</link><description>skip</description><pubDate>Sun, 16 Aug 2026 07:00:00 +0000</pubDate></item>
</channel></rss>`)
	}))
	defer server.Close()

	provider := NewProvider(Config{SourceID: "wire", Publisher: "Example Wire", FeedURL: server.URL, AllowedArticleHosts: []string{"example.com"}, Language: "en", Timeout: time.Second, MaxItems: 10})
	items, err := provider.Fetch(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(items) != 1 {
		t.Fatalf("items=%+v", items)
	}
	item := items[0]
	if item.SourceID != "wire" || item.SourceArticleID != "wire-42" || item.Publisher != "Example Wire" || item.Language != "en" || item.CanonicalURL != "https://news.example.com/story" {
		t.Fatalf("provenance=%+v", item)
	}
	if len(item.Categories) != 1 || item.Categories[0] != "Technology" || !strings.Contains(item.Summary, "under pressure") {
		t.Fatalf("normalized item=%+v", item)
	}
}

func TestProviderRejectsInvalidStatusOversizedFeedAndMalformedXML(t *testing.T) {
	cases := []struct {
		name    string
		handler http.HandlerFunc
	}{
		{name: "status", handler: func(w http.ResponseWriter, _ *http.Request) { http.Error(w, "no", http.StatusBadGateway) }},
		{name: "oversized", handler: func(w http.ResponseWriter, _ *http.Request) {
			_, _ = w.Write([]byte(strings.Repeat("x", maxFeedBytes+1)))
		}},
		{name: "malformed", handler: func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(`<rss><channel><item>`)) }},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(tc.handler)
			defer server.Close()
			provider := NewProvider(Config{SourceID: "test", Publisher: "Test", FeedURL: server.URL, AllowedArticleHosts: []string{"example.com"}, Timeout: time.Second})
			if _, err := provider.Fetch(context.Background()); err == nil {
				t.Fatal("expected fetch failure")
			}
		})
	}
}

func TestProviderHonorsContextCancellation(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		<-r.Context().Done()
	}))
	defer server.Close()
	provider := NewProvider(Config{SourceID: "test", Publisher: "Test", FeedURL: server.URL, AllowedArticleHosts: []string{"example.com"}, Timeout: time.Second})
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := provider.Fetch(ctx); err == nil {
		t.Fatal("expected cancellation")
	}
}
