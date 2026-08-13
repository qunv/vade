package httpapi

import (
	"strings"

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

func applyConfigDefaults(cfg *Config) {
	appconfig.ApplyDefaults(cfg)
}
