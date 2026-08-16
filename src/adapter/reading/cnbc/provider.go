package cnbc

import (
	"context"
	"errors"
	"time"

	readingrss "vade.dev/adapter/reading/rss"
	readingmodel "vade.dev/core/reading/model"
)

type Config struct {
	FeedURL  string
	Timeout  time.Duration
	MaxItems int
}

type Provider struct {
	inner *readingrss.Provider
}

func NewProvider(cfg Config) *Provider {
	return &Provider{inner: readingrss.NewProvider(readingrss.Config{
		SourceID: "cnbc", Publisher: "CNBC", FeedURL: cfg.FeedURL,
		AllowedArticleHosts: []string{"cnbc.com"}, Language: "en", Timeout: cfg.Timeout, MaxItems: cfg.MaxItems,
	})}
}

func (p *Provider) Descriptor() readingmodel.SourceDescriptor {
	return readingmodel.SourceDescriptor{ID: "cnbc", Name: "CNBC", Type: "cnbc", Publisher: "CNBC"}
}

func (p *Provider) Fetch(ctx context.Context) ([]readingmodel.RawArticle, error) {
	if p == nil || p.inner == nil {
		return nil, errors.New("CNBC feed is not configured")
	}
	return p.inner.Fetch(ctx)
}
