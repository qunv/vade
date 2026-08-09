package main

import (
	"fmt"
	"log"

	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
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
	server := &apiServer{
		db:        sqlDB,
		auth:      newAuthAPI(db, cfg),
		vocab:     vocabapp.NewVocabularyService(repository),
		clients:   vocabapp.NewClientService(repository),
		reviews:   vocabapp.NewReviewService(repository, fsrsadapter.NewScheduler()),
		reminders: vocabapp.NewReminderService(repository),
	}
	address := fmt.Sprintf(":%d", cfg.App.Port)
	log.Printf("vade API listening on %s", address)
	if err := newRouter(server).Run(address); err != nil {
		log.Fatal(err)
	}
}
