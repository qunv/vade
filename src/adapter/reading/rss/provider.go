package rss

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
	"unicode/utf8"

	readingmodel "vade.dev/core/reading/model"
)

const (
	maxFeedBytes         = 2 * 1024 * 1024
	maxArticleCategories = 6
	maxCategoryBytes     = 80
	maxTitleBytes        = 512
	maxSummaryBytes      = 4096
	maxAuthorBytes       = 256
	maxSourceArticleID   = 256
	maxRedirects         = 3
)

var htmlTagPattern = regexp.MustCompile(`<[^>]+>`)

type Config struct {
	SourceID            readingmodel.SourceID
	Publisher           string
	FeedURL             string
	AllowedArticleHosts []string
	Language            string
	Timeout             time.Duration
	MaxItems            int
}

type Provider struct {
	descriptor          readingmodel.SourceDescriptor
	feedURL             string
	feedHost            string
	allowedArticleHosts []string
	language            string
	maxItems            int
	client              *http.Client
}

func NewProvider(cfg Config) *Provider {
	timeout := cfg.Timeout
	if timeout <= 0 {
		timeout = 6 * time.Second
	}
	maxItems := cfg.MaxItems
	if maxItems <= 0 || maxItems > 100 {
		maxItems = 60
	}
	feedURL := strings.TrimSpace(cfg.FeedURL)
	feedHost := ""
	if parsed, err := url.Parse(feedURL); err == nil {
		feedHost = strings.ToLower(parsed.Hostname())
	}
	allowed := make([]string, 0, len(cfg.AllowedArticleHosts))
	for _, host := range cfg.AllowedArticleHosts {
		host = strings.ToLower(strings.TrimSpace(host))
		if host != "" {
			allowed = append(allowed, host)
		}
	}
	language := strings.ToLower(strings.TrimSpace(cfg.Language))
	if language == "" {
		language = "en"
	}
	provider := &Provider{
		descriptor: readingmodel.SourceDescriptor{ID: cfg.SourceID, Name: strings.TrimSpace(cfg.Publisher), Type: "rss", Publisher: strings.TrimSpace(cfg.Publisher)},
		feedURL:    feedURL, feedHost: feedHost, allowedArticleHosts: allowed, language: language, maxItems: maxItems,
	}
	provider.client = &http.Client{
		Timeout: timeout,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= maxRedirects {
				return errors.New("reading feed redirect limit exceeded")
			}
			if feedHost == "" || !strings.EqualFold(req.URL.Hostname(), feedHost) {
				return errors.New("reading feed redirect changed host")
			}
			return nil
		},
	}
	return provider
}

func (p *Provider) Descriptor() readingmodel.SourceDescriptor {
	if p == nil {
		return readingmodel.SourceDescriptor{}
	}
	return p.descriptor
}

func (p *Provider) Fetch(ctx context.Context) ([]readingmodel.RawArticle, error) {
	if p == nil || p.feedURL == "" || p.descriptor.ID == "" || p.descriptor.Publisher == "" || len(p.allowedArticleHosts) == 0 {
		return nil, errors.New("reading RSS source is not configured")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, p.feedURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/rss+xml, application/xml;q=0.9, text/xml;q=0.8")
	req.Header.Set("User-Agent", "Vade-Reading/1.0 (+https://github.com/qunv/vade)")
	resp, err := p.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("reading RSS feed returned status %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxFeedBytes+1))
	if err != nil {
		return nil, err
	}
	if len(body) > maxFeedBytes {
		return nil, errors.New("reading RSS feed exceeded size limit")
	}
	var feed rssFeed
	if err := xml.Unmarshal(body, &feed); err != nil {
		return nil, fmt.Errorf("decode reading RSS feed: %w", err)
	}
	items := make([]readingmodel.RawArticle, 0, min(len(feed.Channel.Items), p.maxItems))
	for _, item := range feed.Channel.Items {
		if len(items) >= p.maxItems {
			break
		}
		publishedAt, ok := parsePublishedAt(item.PubDate)
		if !ok {
			continue
		}
		articleURL, ok := safeArticleURL(item.Link, p.allowedArticleHosts)
		if !ok {
			continue
		}
		title := boundedText(normalizeText(item.Title), maxTitleBytes)
		if title == "" {
			continue
		}
		author := normalizeText(item.Creator)
		if author == "" {
			author = normalizeText(item.Author)
		}
		items = append(items, readingmodel.RawArticle{
			SourceID: p.descriptor.ID, SourceArticleID: boundedText(normalizeText(item.GUID), maxSourceArticleID), Publisher: p.descriptor.Publisher,
			Title: title, CanonicalURL: articleURL, Summary: boundedText(normalizeHTMLText(item.Description), maxSummaryBytes), Author: boundedText(author, maxAuthorBytes),
			Categories: normalizeCategories(item.Categories), Language: p.language, PublishedAt: publishedAt,
		})
	}
	return items, nil
}

type rssFeed struct {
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
	GUID        string   `xml:"guid"`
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

func safeArticleURL(raw string, allowedHosts []string) (string, bool) {
	parsed, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || parsed.Scheme != "https" || parsed.Hostname() == "" || parsed.User != nil {
		return "", false
	}
	host := strings.ToLower(parsed.Hostname())
	allowed := false
	for _, candidate := range allowedHosts {
		if host == candidate || strings.HasSuffix(host, "."+candidate) {
			allowed = true
			break
		}
	}
	if !allowed {
		return "", false
	}
	parsed.Fragment = ""
	return parsed.String(), true
}

func normalizeHTMLText(raw string) string {
	return normalizeText(html.UnescapeString(htmlTagPattern.ReplaceAllString(raw, " ")))
}

func normalizeCategories(values []string) []string {
	capacity := min(len(values), maxArticleCategories)
	out := make([]string, 0, capacity)
	seen := make(map[string]struct{}, len(values))
	for _, raw := range values {
		value := boundedText(normalizeHTMLText(raw), maxCategoryBytes)
		if value == "" {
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

func boundedText(value string, limit int) string {
	value = strings.TrimSpace(value)
	if len(value) <= limit {
		return value
	}
	for len(value) > limit {
		_, size := utf8.DecodeLastRuneInString(value)
		if size <= 0 {
			return ""
		}
		value = value[:len(value)-size]
	}
	return strings.TrimSpace(value)
}
