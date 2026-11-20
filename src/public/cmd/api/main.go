package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"sync"
	"syscall"
	"time"

	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	authlocal "vade.dev/adapter/auth/local"
	authoidc "vade.dev/adapter/auth/oidc"
	freeenrich "vade.dev/adapter/enrich/free"
	wiktionarylexicon "vade.dev/adapter/lexicon/wiktionary"
	pgauth "vade.dev/adapter/pg/auth"
	readingpg "vade.dev/adapter/pg/reading"
	pgvocab "vade.dev/adapter/pg/vocab"
	readingcnbc "vade.dev/adapter/reading/cnbc"
	readingopenai "vade.dev/adapter/reading/embedding/openai"
	readingrss "vade.dev/adapter/reading/rss"
	fsrsadapter "vade.dev/adapter/srs/fsrs"
	authapp "vade.dev/core/auth/app"
	authprovider "vade.dev/core/auth/provider"
	readingapp "vade.dev/core/reading/app"
	readingmodel "vade.dev/core/reading/model"
	readingprovider "vade.dev/core/reading/provider"
	vocabapp "vade.dev/core/vocab/app"
	appconfig "vade.dev/public/config"
	"vade.dev/public/httpapi"
)

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))
	cfg, err := appconfig.Load()
	if err != nil {
		fatal("load configuration", err)
	}
	db, err := gorm.Open(postgres.Open(cfg.DSN()), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		fatal("connect database", err)
	}
	sqlDB, err := db.DB()
	if err != nil {
		fatal("database handle", err)
	}
	sqlDB.SetMaxOpenConns(cfg.App.Datasource.MaxOpenConns)
	sqlDB.SetMaxIdleConns(cfg.App.Datasource.MaxIdleConns)
	sqlDB.SetConnMaxLifetime(time.Duration(cfg.App.Datasource.ConnMaxLifetimeMinutes) * time.Minute)
	sqlDB.SetConnMaxIdleTime(time.Duration(cfg.App.Datasource.ConnMaxIdleTimeMinutes) * time.Minute)
	if err := sqlDB.Ping(); err != nil {
		fatal("database ping", err)
	}

	authService := authapp.NewService(
		pgauth.NewRepository(db),
		authlocal.NewPasswordHasher(),
		authlocal.NewTokenManager(cfg.App.Auth.JWTSecret),
		authapp.Config{
			AccessTTL:         time.Duration(cfg.App.Auth.AccessTokenTTLMinutes) * time.Minute,
			RefreshTTL:        time.Duration(cfg.App.Auth.RefreshTokenTTLMinutes) * time.Minute,
			RefreshReuseGrace: authapp.DefaultRefreshReuseGrace,
		},
	)
	ssoProviders := make(map[string]authprovider.IdentityProvider, 2)
	if cfg.GoogleSSOEnabled() {
		g := cfg.App.Auth.SSO.Google
		ssoProviders[authprovider.Google] = authoidc.NewGoogle(authoidc.GoogleConfig{
			ClientID: g.ClientID, ClientSecret: g.ClientSecret, CallbackURL: g.CallbackURL,
			AuthorizationURL: g.AuthorizationURL, TokenURL: g.TokenURL, JWKSURL: g.JWKSURL,
		}, nil)
	}
	if cfg.AppleSSOEnabled() {
		a := cfg.App.Auth.SSO.Apple
		ssoProviders[authprovider.Apple] = authoidc.NewApple(authoidc.AppleConfig{
			ClientID: a.ClientID, TeamID: a.TeamID, KeyID: a.KeyID, PrivateKey: a.PrivateKey, CallbackURL: a.CallbackURL,
			AuthorizationURL: a.AuthorizationURL, TokenURL: a.TokenURL, JWKSURL: a.JWKSURL,
		}, nil)
	}
	repository := pgvocab.NewRepository(db)
	readingMemoryRepository := readingpg.NewRepository(db)
	offlineLexicon := wiktionarylexicon.New()
	if err := offlineLexicon.Load(); err != nil {
		fatal("load offline lexicon", err)
	}
	enrichmentProvider := freeenrich.NewProviderWithConfig(freeenrich.Config{
		Lexicon:           offlineLexicon,
		DictionaryBaseURL: cfg.App.Enrichment.DictionaryBaseURL, TranslationBaseURL: cfg.App.Enrichment.TranslationBaseURL,
		Timeout:               time.Duration(cfg.App.Enrichment.TimeoutMS) * time.Millisecond,
		CacheTTL:              time.Duration(cfg.App.Enrichment.CacheTTLMinutes) * time.Minute,
		MaxRequestsPerMinute:  cfg.App.Enrichment.MaxRequestsPerMinute,
		MaxConcurrentRequests: cfg.App.Enrichment.MaxConcurrentRequests,
	})
	vocabulary := vocabapp.NewVocabularyService(repository)
	// Curated topic words get their editorial meaning first; translation jobs
	// use the plain provider.
	lexical := vocabapp.NewLexicalService(repository, vocabapp.NewEditorialProvider(enrichmentProvider))
	translations := vocabapp.NewTranslationService(repository, enrichmentProvider)
	study := vocabapp.NewStudyService(repository, repository, repository)
	library := vocabapp.NewLibraryService(repository)
	topics := vocabapp.NewTopicService(repository, vocabulary)
	progress := vocabapp.NewProgressService(repository, repository)
	practice := vocabapp.NewPracticeService(repository)
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	var reading *readingapp.Service
	if cfg.App.Reading.Enabled {
		sources := make([]readingapp.SourceConfig, 0, len(cfg.EffectiveReadingSources()))
		for _, sourceCfg := range cfg.EffectiveReadingSources() {
			if !sourceCfg.Enabled {
				continue
			}
			var sourceConfig readingapp.SourceConfig
			switch sourceCfg.Type {
			case "cnbc":
				sourceConfig.Source = readingcnbc.NewProvider(readingcnbc.Config{
					FeedURL: sourceCfg.FeedURL, Timeout: time.Duration(sourceCfg.TimeoutMS) * time.Millisecond, MaxItems: sourceCfg.MaxItems,
				})
			case "rss":
				sourceConfig.Source = readingrss.NewProvider(readingrss.Config{
					SourceID: readingmodel.SourceID(sourceCfg.ID), Publisher: sourceCfg.Publisher, FeedURL: sourceCfg.FeedURL,
					AllowedArticleHosts: sourceCfg.AllowedArticleHosts, Language: sourceCfg.Language,
					Timeout: time.Duration(sourceCfg.TimeoutMS) * time.Millisecond, MaxItems: sourceCfg.MaxItems,
				})
			}
			sourceConfig.CacheTTL = time.Duration(sourceCfg.CacheTTLMinutes) * time.Minute
			sourceConfig.MaxItems = sourceCfg.MaxItems
			sourceConfig.Capabilities = readingapp.SourceCapabilities{
				DisplayExcerpt:   sourceCfg.HasCapability(readingapp.SourceCapabilityDisplayExcerpt),
				LocalLearning:    sourceCfg.HasCapability(readingapp.SourceCapabilityLocalLearning),
				ExternalSemantic: sourceCfg.HasCapability(readingapp.SourceCapabilityExternalSemantic),
			}
			sources = append(sources, sourceConfig)
		}
		semanticCfg := cfg.App.Reading.Semantic
		var embedder readingprovider.Embedder
		if semanticCfg.Enabled {
			switch semanticCfg.Provider {
			case "openai":
				embedder = readingopenai.NewProvider(readingopenai.Config{
					Endpoint: semanticCfg.Endpoint, APIKey: semanticCfg.OpenAIAPIKey, Model: semanticCfg.Model, ModelVersion: semanticCfg.ModelVersion,
					Dimensions: semanticCfg.Dimensions, Timeout: time.Duration(semanticCfg.TimeoutMS) * time.Millisecond, MaxBatchSize: semanticCfg.MaxBatchSize,
				})
			}
		}
		// Misses resolve only through the offline lexicon: Today's Reading must
		// not spend the network translation quota (see lexicalPreviewer).
		sharedLexicon := newReadingLexicon(repository, offlineReadingPreviewer{lookup: offlineLexicon}, cfg.App.Enrichment.MaxConcurrentRequests)
		reading = readingapp.NewServiceWithRuntimeDependencies(sources, embedder, repository, readingMemoryRepository, sharedLexicon, readingapp.Config{
			CacheTTL: time.Duration(cfg.App.Reading.CacheTTLMinutes) * time.Minute, MaxArticles: cfg.App.Reading.MaxArticles,
			Semantic: readingapp.SemanticConfig{
				Enabled: semanticCfg.Enabled, Mode: semanticCfg.Mode, SimilarityThreshold: semanticCfg.SimilarityThreshold, TopicSimilarityThreshold: semanticCfg.TopicSimilarityThreshold,
				EventWindow: time.Duration(semanticCfg.EventWindowMinutes) * time.Minute, StructuralWindow: time.Duration(semanticCfg.StructuralWindowMinutes) * time.Minute,
				MaxBatchSize: semanticCfg.MaxBatchSize, EmbeddingCacheSize: semanticCfg.EmbeddingCacheEntries, Timeout: time.Duration(semanticCfg.TimeoutMS) * time.Millisecond,
			},
			TopicRanking: readingapp.TopicRankingConfig{
				EventWeight: cfg.App.Reading.TopicRanking.EventWeight, SourceWeight: cfg.App.Reading.TopicRanking.SourceWeight, FreshnessWeight: cfg.App.Reading.TopicRanking.FreshnessWeight,
				NewsWeight: cfg.App.Reading.TopicRanking.NewsWeight, EnglishWeight: cfg.App.Reading.TopicRanking.EnglishWeight, ExpressionWeight: cfg.App.Reading.TopicRanking.ExpressionWeight,
			},
			Expressions: readingapp.ExpressionConfig{
				Enabled: cfg.App.Reading.Expressions.Enabled, Mode: cfg.App.Reading.Expressions.Mode, MaxCandidates: cfg.App.Reading.Expressions.MaxCandidates,
				MaxArticleCandidates: cfg.App.Reading.Expressions.MaxArticleCandidates, MaxArticleSuggestions: cfg.App.Reading.Expressions.MaxArticleSuggestions, MaxTopicSuggestions: cfg.App.Reading.Expressions.MaxTopicSuggestions,
				Lexicon: readingExpressionLexicon{lookup: offlineLexicon},
			},
			Memory: readingapp.MemoryConfig{
				Enabled: cfg.App.Reading.Memory.Enabled, SimilarityThreshold: cfg.App.Reading.Memory.SimilarityThreshold,
				WindowDays: cfg.App.Reading.Memory.WindowDays, RetentionDays: cfg.App.Reading.Memory.RetentionDays, MaxIdentities: cfg.App.Reading.Memory.MaxIdentities,
				Timeout: time.Duration(cfg.App.Reading.Memory.TimeoutMS) * time.Millisecond,
			},
		})
	}
	workerDone := make(chan struct{})
	go func() {
		defer close(workerDone)
		var group sync.WaitGroup
		group.Add(2)
		go func() {
			defer group.Done()
			runEnrichmentWorkers(ctx, "lexical_enrichment_worker", lexical, cfg.App.Enrichment.Workers)
		}()
		go func() {
			defer group.Done()
			// Translation shares one MyMemory quota; a single worker drains it.
			runEnrichmentWorkers(ctx, "translation_worker", translations, 1)
		}()
		group.Wait()
	}()

	router, err := httpapi.NewRouter(httpapi.Dependencies{
		Auth:            authService,
		SSOProviders:    ssoProviders,
		SQLDB:           sqlDB,
		Vocabulary:      vocabulary,
		Lexical:         lexical,
		Library:         library,
		Topics:          topics,
		Clients:         vocabapp.NewClientService(repository),
		Reviews:         vocabapp.NewReviewService(repository, fsrsadapter.NewScheduler()),
		Study:           study,
		Progress:        progress,
		Practice:        practice,
		Reminders:       vocabapp.NewReminderService(repository),
		Reading:         reading,
		EnrichmentStats: enrichmentProvider.Stats,
		JobQueueStats:   repository.JobQueueStats,
		TranslationJobs: translations.Stats,
	}, cfg)
	if err != nil {
		fatal("configure HTTP router", err)
	}
	address := fmt.Sprintf(":%d", cfg.App.Port)
	httpServer := &http.Server{
		Addr:              address,
		Handler:           router,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      20 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	slog.Info("api_listening", "address", address, "environment", cfg.App.Environment)
	serveErr := make(chan error, 1)
	go func() { serveErr <- httpServer.ListenAndServe() }()
	select {
	case err := <-serveErr:
		if err != nil && !errors.Is(err, http.ErrServerClosed) {
			fatal("serve HTTP", err)
		}
	case <-ctx.Done():
		slog.Info("shutdown_started")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := httpServer.Shutdown(shutdownCtx); err != nil {
			slog.Error("http_shutdown", "error", err)
		}
		select {
		case <-workerDone:
		case <-shutdownCtx.Done():
			slog.Warn("enrichment_worker_shutdown_timeout")
		}
		slog.Info("shutdown_complete")
	}
}

func fatal(message string, err error) {
	slog.Error(message, "error", err)
	os.Exit(1)
}

type jobProcessor interface {
	ProcessNext(ctx context.Context, now time.Time) (bool, error)
}

func runEnrichmentWorkers(ctx context.Context, name string, service jobProcessor, workers int) {
	if workers < 1 {
		workers = 1
	}
	var group sync.WaitGroup
	group.Add(workers)
	for i := 0; i < workers; i++ {
		go func() {
			defer group.Done()
			runEnrichmentWorker(ctx, name, service)
		}()
	}
	group.Wait()
}

func runEnrichmentWorker(ctx context.Context, name string, service jobProcessor) {
	for ctx.Err() == nil {
		processed, err := service.ProcessNext(ctx, time.Now().UTC())
		if err != nil {
			if ctx.Err() != nil {
				return
			}
			slog.Error(name, "error", err)
			if !waitForWorker(ctx, 2*time.Second) {
				return
			}
			continue
		}
		if !processed && !waitForWorker(ctx, 2*time.Second) {
			return
		}
	}
}

func waitForWorker(ctx context.Context, duration time.Duration) bool {
	timer := time.NewTimer(duration)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-timer.C:
		return true
	}
}
