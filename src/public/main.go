package main

import (
	"context"
	"fmt"
	"log"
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
	cfg, err := loadConfig()
	if err != nil {
		log.Fatal(err)
	}
	db, err := gorm.Open(postgres.Open(cfg.dsn()), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		log.Fatalf("connect database: %v", err)
	}
	sqlDB, err := db.DB()
	if err != nil {
		log.Fatalf("database handle: %v", err)
	}
	if err := sqlDB.Ping(); err != nil {
		log.Fatalf("database ping: %v", err)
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
		log.Fatalf("configure HTTP router: %v", err)
	}
	address := fmt.Sprintf(":%d", cfg.App.Port)
	log.Printf("vade API listening on %s environment=%s", address, cfg.App.Environment)
	if err := router.Run(address); err != nil {
		log.Fatal(err)
	}
}

func runEnrichmentWorker(service *vocabapp.LexicalService) {
	ctx := context.Background()
	for {
		processed, err := service.ProcessNext(ctx, time.Now().UTC())
		if err != nil {
			log.Printf("lexical enrichment worker: %v", err)
			time.Sleep(2 * time.Second)
			continue
		}
		if !processed {
			time.Sleep(2 * time.Second)
		}
	}
}
