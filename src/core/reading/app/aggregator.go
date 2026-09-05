package app

import (
	"context"
	"errors"
	"net/url"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"vade.dev/core/reading/model"
	"vade.dev/core/reading/provider"
)

const (
	defaultSourceCacheTTL    = 15 * time.Minute
	defaultSourceMaxItems    = 60
	maxSourceMaxItems        = 100
	backgroundRefreshTimeout = 30 * time.Second
)

const (
	SourceCapabilityDisplayExcerpt   = "display-excerpt"
	SourceCapabilityLocalLearning    = "local-learning-analysis"
	SourceCapabilityExternalSemantic = "external-semantic-analysis"
)

type SourceCapabilities struct {
	DisplayExcerpt   bool
	LocalLearning    bool
	ExternalSemantic bool
}

func (c SourceCapabilities) Labels() []string {
	out := make([]string, 0, 3)
	if c.DisplayExcerpt {
		out = append(out, SourceCapabilityDisplayExcerpt)
	}
	if c.LocalLearning {
		out = append(out, SourceCapabilityLocalLearning)
	}
	if c.ExternalSemantic {
		out = append(out, SourceCapabilityExternalSemantic)
	}
	return out
}

type SourceConfig struct {
	Source       provider.Source
	CacheTTL     time.Duration
	MaxItems     int
	Capabilities SourceCapabilities
}

type SourceStats struct {
	SourceID         model.SourceID `json:"source_id"`
	Publisher        string         `json:"publisher"`
	FetchAttempts    uint64         `json:"fetch_attempts"`
	FetchSuccesses   uint64         `json:"fetch_successes"`
	FetchFailures    uint64         `json:"fetch_failures"`
	CacheHits        uint64         `json:"cache_hits"`
	StaleServed      uint64         `json:"stale_served"`
	ArticlesFetched  uint64         `json:"articles_fetched"`
	ArticlesAccepted uint64         `json:"articles_accepted"`
	ArticlesRejected uint64         `json:"articles_rejected"`
	RefreshLatencyMS float64        `json:"refresh_latency_ms"`
}

type StatsSnapshot struct {
	Sources     []SourceStats        `json:"sources"`
	Semantic    *SemanticStats       `json:"semantic,omitempty"`
	Topics      *TopicStats          `json:"topics,omitempty"`
	Expressions *ExpressionStats     `json:"expressions,omitempty"`
	Learner     *LearnerOverlayStats `json:"learner_overlay,omitempty"`
	Memory      *MemoryStats         `json:"topic_memory,omitempty"`
}

type sourceCounters struct {
	fetchAttempts        atomic.Uint64
	fetchSuccesses       atomic.Uint64
	fetchFailures        atomic.Uint64
	cacheHits            atomic.Uint64
	staleServed          atomic.Uint64
	articlesFetched      atomic.Uint64
	articlesAccepted     atomic.Uint64
	articlesRejected     atomic.Uint64
	refreshLatencyMicros atomic.Uint64
}

type sourceRefresh struct {
	done             chan struct{}
	items            []model.RawArticle
	fetched          time.Time
	stale            bool
	retryAfterCancel bool
	err              error
}

type sourceState struct {
	source       provider.Source
	descriptor   model.SourceDescriptor
	cacheTTL     time.Duration
	maxItems     int
	capabilities SourceCapabilities

	mu      sync.Mutex
	cache   []model.RawArticle
	fetched time.Time
	refresh *sourceRefresh
	stats   sourceCounters
}

type SourceAggregator struct {
	sources      []*sourceState
	capabilities map[model.SourceID]SourceCapabilities
}

type aggregateLoad struct {
	items     []model.RawArticle
	statuses  []model.SourceStatus
	fetchedAt time.Time
	stale     bool
}

type sourceLoad struct {
	items  []model.RawArticle
	status model.SourceStatus
}

func newSourceAggregator(configs []SourceConfig) *SourceAggregator {
	sources := make([]*sourceState, 0, len(configs))
	capabilities := make(map[model.SourceID]SourceCapabilities, len(configs))
	seenSourceIDs := make(map[model.SourceID]struct{}, len(configs))
	for _, cfg := range configs {
		if cfg.Source == nil {
			continue
		}
		descriptor := cfg.Source.Descriptor()
		descriptor.ID = model.SourceID(strings.TrimSpace(string(descriptor.ID)))
		if descriptor.ID == "" {
			continue
		}
		if _, duplicate := seenSourceIDs[descriptor.ID]; duplicate {
			// Source identity is the aggregation/cache key. Keeping the first
			// configured source makes duplicate configuration deterministic instead
			// of racing two providers into the same result slot.
			continue
		}
		seenSourceIDs[descriptor.ID] = struct{}{}
		cacheTTL := cfg.CacheTTL
		if cacheTTL <= 0 {
			cacheTTL = defaultSourceCacheTTL
		}
		maxItems := cfg.MaxItems
		if maxItems <= 0 {
			maxItems = defaultSourceMaxItems
		}
		if maxItems > maxSourceMaxItems {
			maxItems = maxSourceMaxItems
		}
		resolvedCapabilities := cfg.Capabilities
		if !resolvedCapabilities.DisplayExcerpt && !resolvedCapabilities.LocalLearning && !resolvedCapabilities.ExternalSemantic {
			// Preserve the legacy construction path: callers that predate source
			// policies keep the full Reading behavior until they opt into an
			// explicit capability set.
			resolvedCapabilities = SourceCapabilities{DisplayExcerpt: true, LocalLearning: true, ExternalSemantic: true}
		}
		capabilities[descriptor.ID] = resolvedCapabilities
		sources = append(sources, &sourceState{source: cfg.Source, descriptor: descriptor, cacheTTL: cacheTTL, maxItems: maxItems, capabilities: resolvedCapabilities})
	}
	return &SourceAggregator{sources: sources, capabilities: capabilities}
}

func (a *SourceAggregator) sourceCapabilities(sourceID model.SourceID) SourceCapabilities {
	if a == nil {
		return SourceCapabilities{}
	}
	return a.capabilities[sourceID]
}

func (a *SourceAggregator) load(ctx context.Context, now time.Time) (aggregateLoad, error) {
	if a == nil || len(a.sources) == 0 {
		return aggregateLoad{}, ErrSourceUnavailable
	}
	preferCached := len(a.sources) > 1 && a.anyCached()
	results := make(chan sourceLoad, len(a.sources))
	var wg sync.WaitGroup
	wg.Add(len(a.sources))
	for _, source := range a.sources {
		source := source
		go func() {
			defer wg.Done()
			results <- source.load(ctx, now, preferCached)
		}()
	}
	wg.Wait()
	close(results)

	byID := make(map[model.SourceID]sourceLoad, len(a.sources))
	for result := range results {
		byID[result.status.SourceID] = result
	}
	out := aggregateLoad{items: make([]model.RawArticle, 0), statuses: make([]model.SourceStatus, 0, len(a.sources))}
	usable := 0
	for _, source := range a.sources {
		result := byID[source.descriptor.ID]
		out.statuses = append(out.statuses, result.status)
		if !result.status.Available {
			out.stale = true
			continue
		}
		usable++
		out.items = append(out.items, result.items...)
		if result.status.Stale {
			out.stale = true
		}
		if out.fetchedAt.IsZero() || (!result.status.FetchedAt.IsZero() && result.status.FetchedAt.Before(out.fetchedAt)) {
			out.fetchedAt = result.status.FetchedAt
		}
	}
	if usable == 0 {
		return aggregateLoad{}, ErrSourceUnavailable
	}
	return out, nil
}

func (a *SourceAggregator) anyCached() bool {
	for _, source := range a.sources {
		source.mu.Lock()
		hasCache := len(source.cache) > 0
		source.mu.Unlock()
		if hasCache {
			return true
		}
	}
	return false
}

func (a *SourceAggregator) statsSnapshot() StatsSnapshot {
	if a == nil {
		return StatsSnapshot{}
	}
	out := StatsSnapshot{Sources: make([]SourceStats, 0, len(a.sources))}
	for _, source := range a.sources {
		attempts := source.stats.fetchAttempts.Load()
		latency := 0.0
		if attempts > 0 {
			latency = float64(source.stats.refreshLatencyMicros.Load()) / float64(attempts) / 1000
		}
		out.Sources = append(out.Sources, SourceStats{
			SourceID: source.descriptor.ID, Publisher: source.descriptor.Publisher,
			FetchAttempts: source.stats.fetchAttempts.Load(), FetchSuccesses: source.stats.fetchSuccesses.Load(), FetchFailures: source.stats.fetchFailures.Load(),
			CacheHits: source.stats.cacheHits.Load(), StaleServed: source.stats.staleServed.Load(),
			ArticlesFetched: source.stats.articlesFetched.Load(), ArticlesAccepted: source.stats.articlesAccepted.Load(), ArticlesRejected: source.stats.articlesRejected.Load(),
			RefreshLatencyMS: latency,
		})
	}
	sort.SliceStable(out.Sources, func(i, j int) bool { return out.Sources[i].SourceID < out.Sources[j].SourceID })
	return out
}

func (s *sourceState) load(ctx context.Context, now time.Time, preferCached bool) sourceLoad {
	s.mu.Lock()
	if len(s.cache) > 0 && now.Sub(s.fetched) < s.cacheTTL {
		items := cloneRawArticles(s.cache)
		status := s.statusLocked(false, true, len(items))
		s.stats.cacheHits.Add(1)
		s.mu.Unlock()
		return sourceLoad{items: items, status: status}
	}
	if refresh := s.refresh; refresh != nil {
		if len(s.cache) > 0 {
			items := cloneRawArticles(s.cache)
			status := s.statusLocked(true, true, len(items))
			s.stats.staleServed.Add(1)
			s.mu.Unlock()
			return sourceLoad{items: items, status: status}
		}
		if preferCached {
			status := s.statusLocked(false, false, 0)
			s.mu.Unlock()
			return sourceLoad{status: status}
		}
		s.mu.Unlock()
		select {
		case <-refresh.done:
			if refresh.retryAfterCancel && ctx.Err() == nil {
				return s.load(ctx, now, preferCached)
			}
			if refresh.err != nil {
				return sourceLoad{status: s.unavailableStatus()}
			}
			return sourceLoad{items: cloneRawArticles(refresh.items), status: s.status(refresh.stale, true, len(refresh.items), refresh.fetched)}
		case <-ctx.Done():
			return sourceLoad{status: s.unavailableStatus()}
		}
	}
	if preferCached {
		if len(s.cache) > 0 {
			items := cloneRawArticles(s.cache)
			status := s.statusLocked(true, true, len(items))
			s.stats.staleServed.Add(1)
			s.startBackgroundRefreshLocked(now)
			s.mu.Unlock()
			return sourceLoad{items: items, status: status}
		}
		status := s.statusLocked(false, false, 0)
		s.startBackgroundRefreshLocked(now)
		s.mu.Unlock()
		return sourceLoad{status: status}
	}
	refresh := &sourceRefresh{done: make(chan struct{})}
	s.refresh = refresh
	s.mu.Unlock()
	s.runRefresh(ctx, now, refresh)
	if refresh.err != nil {
		return sourceLoad{status: s.unavailableStatus()}
	}
	return sourceLoad{items: cloneRawArticles(refresh.items), status: s.status(refresh.stale, true, len(refresh.items), refresh.fetched)}
}

func (s *sourceState) startBackgroundRefreshLocked(now time.Time) {
	if s.refresh != nil {
		return
	}
	refresh := &sourceRefresh{done: make(chan struct{})}
	s.refresh = refresh
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), backgroundRefreshTimeout)
		defer cancel()
		s.runRefresh(ctx, now, refresh)
	}()
}

func (s *sourceState) runRefresh(ctx context.Context, now time.Time, refresh *sourceRefresh) {
	started := time.Now()
	s.stats.fetchAttempts.Add(1)
	items, fetchErr := s.source.Fetch(ctx)
	s.stats.refreshLatencyMicros.Add(uint64(max(time.Since(started).Microseconds(), 0)))
	if fetchErr == nil {
		s.stats.fetchSuccesses.Add(1)
		s.stats.articlesFetched.Add(uint64(len(items)))
		var rejected int
		items, rejected = s.normalizeItems(items)
		s.stats.articlesAccepted.Add(uint64(len(items)))
		if rejected > 0 {
			s.stats.articlesRejected.Add(uint64(rejected))
		}
	} else {
		s.stats.fetchFailures.Add(1)
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	if fetchErr == nil {
		s.cache = cloneRawArticles(items)
		s.fetched = now
		refresh.items = cloneRawArticles(s.cache)
		refresh.fetched = s.fetched
	} else if len(s.cache) > 0 {
		refresh.items = cloneRawArticles(s.cache)
		refresh.fetched = s.fetched
		refresh.stale = true
	} else {
		refresh.retryAfterCancel = errors.Is(fetchErr, context.Canceled) || errors.Is(fetchErr, context.DeadlineExceeded)
		refresh.err = ErrSourceUnavailable
	}
	if s.refresh == refresh {
		s.refresh = nil
	}
	close(refresh.done)
}

func (s *sourceState) normalizeItems(items []model.RawArticle) ([]model.RawArticle, int) {
	accepted := make([]model.RawArticle, 0, min(len(items), s.maxItems))
	rejected := 0
	for _, item := range items {
		if len(accepted) >= s.maxItems {
			rejected++
			continue
		}
		item.SourceID = s.descriptor.ID
		item.SourceArticleID = strings.TrimSpace(item.SourceArticleID)
		if item.Publisher = strings.TrimSpace(item.Publisher); item.Publisher == "" {
			item.Publisher = s.descriptor.Publisher
		}
		if item.Language = strings.TrimSpace(item.Language); item.Language == "" {
			item.Language = "en"
		}
		item.CanonicalURL = strings.TrimSpace(item.CanonicalURL)
		item.Title = strings.TrimSpace(item.Title)
		if item.Title == "" || item.PublishedAt.IsZero() || !validReadingArticleURL(item.CanonicalURL) {
			rejected++
			continue
		}
		item.Categories = append([]string(nil), item.Categories...)
		accepted = append(accepted, item)
	}
	return accepted, rejected
}

func validReadingArticleURL(raw string) bool {
	parsed, err := url.Parse(raw)
	return err == nil && parsed.Scheme == "https" && parsed.Host != ""
}

func (s *sourceState) statusLocked(stale, available bool, count int) model.SourceStatus {
	return model.SourceStatus{SourceID: s.descriptor.ID, Publisher: s.descriptor.Publisher, FetchedAt: s.fetched, Stale: stale, Available: available, ItemCount: count, Capabilities: s.capabilities.Labels()}
}

func (s *sourceState) status(stale, available bool, count int, fetched time.Time) model.SourceStatus {
	return model.SourceStatus{SourceID: s.descriptor.ID, Publisher: s.descriptor.Publisher, FetchedAt: fetched, Stale: stale, Available: available, ItemCount: count, Capabilities: s.capabilities.Labels()}
}

func (s *sourceState) unavailableStatus() model.SourceStatus {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.statusLocked(false, false, 0)
}
