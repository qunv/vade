package httpapi

import (
	"strings"
	"time"

	"gorm.io/gorm"
	authlocal "vade.dev/adapter/auth/local"
	pgauth "vade.dev/adapter/pg/auth"
	authapp "vade.dev/core/auth/app"
	authrepo "vade.dev/core/auth/repo"
	appconfig "vade.dev/public/config"
)

type Config = appconfig.Config

func validConfigForTest() Config {
	var cfg Config
	cfg.App.Name = "test"
	cfg.App.Environment = "local"
	cfg.App.Port = 18081
	cfg.App.HTTP.AllowedOrigins = []string{"*"}
	cfg.App.HTTP.AuthRateLimitPerMinute = 30
	cfg.App.Enrichment.DictionaryBaseURL = "https://api.dictionaryapi.dev/api/v2/entries/en/"
	cfg.App.Enrichment.TranslationBaseURL = "https://api.mymemory.translated.net/get"
	cfg.App.Enrichment.TimeoutMS = 8000
	cfg.App.Enrichment.CacheTTLMinutes = 360
	cfg.App.Enrichment.MaxRequestsPerMinute = 120
	cfg.App.Datasource.Host = "127.0.0.1"
	cfg.App.Datasource.Port = 5432
	cfg.App.Datasource.Database = "vade"
	cfg.App.Datasource.Username = "vade"
	cfg.App.Datasource.SSLMode = "disable"
	cfg.App.Auth.JWTSecret = strings.Repeat("t", 32)
	cfg.App.Auth.AccessTokenTTLMinutes = 60
	cfg.App.Auth.RefreshTokenTTLMinutes = 7200
	cfg.App.Auth.SSO.AttemptTTLMinutes = 10
	cfg.App.Auth.SSO.ExchangeTTLMinutes = 2
	return cfg
}

func applyConfigDefaults(cfg *Config) { appconfig.ApplyDefaults(cfg) }

func newAuthAPIForTest(db *gorm.DB, cfg Config) *authAPI {
	var repository authrepo.Repository
	if db != nil {
		repository = pgauth.NewRepository(db)
	}
	service := authapp.NewService(
		repository,
		authlocal.NewPasswordHasher(),
		authlocal.NewTokenManager(cfg.App.Auth.JWTSecret),
		authapp.Config{
			AccessTTL:         time.Duration(cfg.App.Auth.AccessTokenTTLMinutes) * time.Minute,
			RefreshTTL:        time.Duration(cfg.App.Auth.RefreshTokenTTLMinutes) * time.Minute,
			RefreshReuseGrace: authapp.DefaultRefreshReuseGrace,
		},
	)
	return newAuthAPI(service, cfg, nil)
}
