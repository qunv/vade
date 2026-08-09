package main

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"time"

	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	freeenrich "vade.dev/adapter/enrich/free"
	pgvocab "vade.dev/adapter/pg/vocab"
	fsrsadapter "vade.dev/adapter/srs/fsrs"
	vocabapp "vade.dev/core/vocab/app"
)

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))
	cfg, err := loadConfig()
	if err != nil {
		fatal("load configuration", err)
	}
	db, err := gorm.Open(postgres.Open(cfg.dsn()), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		fatal("connect database", err)
	}
	sqlDB, err := db.DB()
	if err != nil {
		fatal("database handle", err)
	}
	if err := sqlDB.Ping(); err != nil {
		fatal("database ping", err)
	}

	repository := pgvocab.NewRepository(db)
	lexical := vocabapp.NewLexicalService(repository, freeenrich.NewProvider())
	study := vocabapp.NewStudyService(repository, repository, repository)
	library := vocabapp.NewLibraryService(repository)
	progress := vocabapp.NewProgressService(repository, repository)
	server := &apiServer{
		db:        sqlDB,
		auth:      newAuthAPI(db, cfg),
		vocab:     vocabapp.NewVocabularyService(repository),
		lexical:   lexical,
		library:   library,
		clients:   vocabapp.NewClientService(repository),
		reviews:   vocabapp.NewReviewService(repository, fsrsadapter.NewScheduler()),
		study:     study,
		progress:  progress,
		reminders: vocabapp.NewReminderService(repository),
	}
	go runEnrichmentWorker(lexical)

	router, err := newRouter(server, cfg)
	if err != nil {
		fatal("configure HTTP router", err)
	}
	address := fmt.Sprintf(":%d", cfg.App.Port)
	slog.Info("api_listening", "address", address, "environment", cfg.App.Environment)
	if err := router.Run(address); err != nil {
		fatal("serve HTTP", err)
	}
}

func fatal(message string, err error) {
	slog.Error(message, "error", err)
	os.Exit(1)
}

func runEnrichmentWorker(service *vocabapp.LexicalService) {
	ctx := context.Background()
	for {
		processed, err := service.ProcessNext(ctx, time.Now().UTC())
		if err != nil {
			slog.Error("lexical_enrichment_worker", "error", err)
			time.Sleep(2 * time.Second)
			continue
		}
		if !processed {
			time.Sleep(2 * time.Second)
		}
	}
}
