package cnbc

import (
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	readingmodel "vade.dev/core/reading/model"
)

const (
	maxFeedBytes         = 2 * 1024 * 1024
	maxArticleCategories = 6
	maxCategoryBytes     = 80
)

var htmlTagPattern = regexp.MustCompile(`<[^>]+>`)

type Config struct {
	FeedURL string
	Timeout time.Duration
}

type Provider struct {
	feedURL string
	client  *http.Client
}

func NewProvider(cfg Config) *Provider {
	timeout := cfg.Timeout
	if timeout <= 0 {
		timeout = 6 * time.Second
	}
	return &Provider{
		feedURL: strings.TrimSpace(cfg.FeedURL),
		client:  &http.Client{Timeout: timeout},
	}
}

func (p *Provider) Name() string { return "CNBC" }

func (p *Provider) Fetch(ctx context.Context) ([]readingmodel.RawArticle, error) {
	if p == nil || p.feedURL == "" {
		return nil, errors.New("CNBC feed URL is not configured")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, p.feedURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/rss+xml, application/xml;q=0.9, text/xml;q=0.8")
	req.Header.Set("User-Agent", "Vade-Reading/1.0")
	resp, err := p.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("CNBC feed returned status %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxFeedBytes+1))
	if err != nil {
		return nil, err
	}
	if len(body) > maxFeedBytes {
		return nil, errors.New("CNBC feed exceeded size limit")
	}
	var feed rss
	if err := xml.Unmarshal(body, &feed); err != nil {
		return nil, fmt.Errorf("decode CNBC feed: %w", err)
	}
	items := make([]readingmodel.RawArticle, 0, len(feed.Channel.Items))
	for _, item := range feed.Channel.Items {
		publishedAt, ok := parsePublishedAt(item.PubDate)
		if !ok {
			continue
		}
		articleURL, ok := safeArticleURL(item.Link)
		if !ok {
			continue
		}
		title := normalizeText(item.Title)
		if title == "" {
			continue
		}
		author := normalizeText(item.Creator)
		if author == "" {
			author = normalizeText(item.Author)
		}
		items = append(items, readingmodel.RawArticle{
			Title: title, URL: articleURL, Summary: normalizeHTMLText(item.Description), Author: author,
			Categories: normalizeCategories(item.Categories), PublishedAt: publishedAt,
		})
	}
	return items, nil
}

type rss struct {
	Channel struct {
		Items []rssItem `xml:"item"`
	} `xml:"channel"`
}

type rssItem struct {
	Title       string   `xml:"title"`
	Link        string   `xml:"link"`
	Description string   `xml:"description"`
	PubDate     string   `xml:"pubDate"`
	Author      string   `xml:"author"`
	Creator     string   `xml:"creator"`
	Categories  []string `xml:"category"`
}

func parsePublishedAt(raw string) (time.Time, bool) {
	raw = strings.TrimSpace(raw)
	for _, layout := range []string{time.RFC1123Z, time.RFC1123, time.RFC822Z, time.RFC822, time.RFC3339} {
		if parsed, err := time.Parse(layout, raw); err == nil {
			return parsed.UTC(), true
		}
	}
	return time.Time{}, false
}

func safeArticleURL(raw string) (string, bool) {
	parsed, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || parsed.Scheme != "https" || parsed.Hostname() == "" {
		return "", false
	}
	host := strings.ToLower(parsed.Hostname())
	if host != "cnbc.com" && !strings.HasSuffix(host, ".cnbc.com") {
		return "", false
	}
	parsed.Fragment = ""
	return parsed.String(), true
}

func normalizeHTMLText(raw string) string {
	return normalizeText(html.UnescapeString(htmlTagPattern.ReplaceAllString(raw, " ")))
}

func normalizeCategories(values []string) []string {
	capacity := len(values)
	if capacity > maxArticleCategories {
		capacity = maxArticleCategories
	}
	out := make([]string, 0, capacity)
	seen := make(map[string]struct{}, len(values))
	for _, raw := range values {
		value := normalizeHTMLText(raw)
		if value == "" || len(value) > maxCategoryBytes {
			continue
		}
		key := strings.ToLower(value)
		if _, exists := seen[key]; exists {
			continue
		}
		seen[key] = struct{}{}
		out = append(out, value)
		if len(out) >= maxArticleCategories {
			break
		}
	}
	return out
}

func normalizeText(raw string) string {
	return strings.Join(strings.Fields(html.UnescapeString(strings.TrimSpace(raw))), " ")
}
