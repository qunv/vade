package config

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/x509"
	"encoding/pem"
	"net/url"
	"os"
	"strings"
	"testing"

	"gopkg.in/yaml.v3"
)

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
	cfg.App.Enrichment.MaxConcurrentRequests = 8
	cfg.App.Enrichment.Workers = 2
	cfg.App.Reading.Enabled = true
	cfg.App.Reading.CNBCFeedURL = "https://www.cnbc.com/id/100003114/device/rss/rss.html"
	cfg.App.Reading.TimeoutMS = 6000
	cfg.App.Reading.CacheTTLMinutes = 15
	cfg.App.Reading.MaxArticles = 24
	cfg.App.Datasource.Host = "127.0.0.1"
	cfg.App.Datasource.Port = 5432
	cfg.App.Datasource.Database = "vade"
	cfg.App.Datasource.Username = "vade"
	cfg.App.Datasource.SSLMode = "disable"
	cfg.App.Datasource.MaxOpenConns = 20
	cfg.App.Datasource.MaxIdleConns = 10
	cfg.App.Datasource.ConnMaxLifetimeMinutes = 30
	cfg.App.Datasource.ConnMaxIdleTimeMinutes = 5
	cfg.App.Auth.JWTSecret = "local-test-secret"
	cfg.App.Auth.AccessTokenTTLMinutes = 60
	cfg.App.Auth.RefreshTokenTTLMinutes = 7200
	cfg.App.Auth.SSO.AttemptTTLMinutes = 10
	cfg.App.Auth.SSO.ExchangeTTLMinutes = 2
	return cfg
}

func TestValidateProductionRequiresExplicitCORSAndStrongJWT(t *testing.T) {
	cfg := validConfigForTest()
	cfg.App.Environment = "production"
	if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "wildcard CORS") {
		t.Fatalf("expected wildcard CORS rejection, got %v", err)
	}
	cfg.App.HTTP.AllowedOrigins = []string{"https://app.example.com"}
	if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "JWT secret") {
		t.Fatalf("expected weak JWT rejection, got %v", err)
	}
	cfg.App.Auth.JWTSecret = "0123456789abcdef0123456789abcdef"
	cfg.App.Observability.OpsToken = "ops-token-0123456789abcdef"
	if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "database password") {
		t.Fatalf("expected default database password rejection, got %v", err)
	}
	cfg.App.Datasource.Password = "production-db-password"
	if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "SSL mode") {
		t.Fatalf("expected disabled database SSL rejection, got %v", err)
	}
	cfg.App.Datasource.SSLMode = "verify-full"
	if err := validateConfig(cfg); err != nil {
		t.Fatalf("valid production config rejected: %v", err)
	}
}

func TestValidateConfigAcceptsChromeExtensionOriginAndRejectsBadProxy(t *testing.T) {
	cfg := validConfigForTest()
	cfg.App.HTTP.AllowedOrigins = []string{"chrome-extension://abcdefghijklmnop"}
	cfg.App.HTTP.TrustedProxies = []string{"10.0.0.0/8", "127.0.0.1"}
	if err := validateConfig(cfg); err != nil {
		t.Fatalf("valid extension/proxy config rejected: %v", err)
	}
	cfg.App.HTTP.TrustedProxies = []string{"proxy.example.com"}
	if err := validateConfig(cfg); err == nil {
		t.Fatal("expected invalid trusted proxy rejection")
	}
}

func TestValidateProductionRequiresHTTPSEnrichmentEndpoints(t *testing.T) {
	cfg := validConfigForTest()
	ApplyDefaults(&cfg)
	cfg.App.Environment = "production"
	cfg.App.HTTP.AllowedOrigins = []string{"https://app.example.com"}
	cfg.App.Auth.JWTSecret = "0123456789abcdef0123456789abcdef"
	cfg.App.Observability.OpsToken = "ops-token-0123456789abcdef"
	cfg.App.Datasource.Password = "production-db-password"
	cfg.App.Datasource.SSLMode = "verify-full"
	cfg.App.Enrichment.DictionaryBaseURL = "http://dictionary.example.com"
	if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "enrichment endpoint") {
		t.Fatalf("expected HTTP provider rejection, got %v", err)
	}
	cfg.App.Enrichment.DictionaryBaseURL = "https://dictionary.example.com"
	cfg.App.Enrichment.TranslationBaseURL = "https://translate.example.com"
	if err := validateConfig(cfg); err != nil {
		t.Fatalf("valid production enrichment config: %v", err)
	}
}

func TestValidateSSOConfigurationAllowsPartialLocalSetupButRequiresCompleteProductionConfig(t *testing.T) {
	cfg := validConfigForTest()
	ApplyDefaults(&cfg)
	cfg.App.Auth.SSO.Google.ClientID = "client"
	cfg.App.Auth.SSO.Google.CallbackURL = "http://localhost:18081/v1/auth/sso/google/callback"
	if err := validateConfig(cfg); err != nil {
		t.Fatalf("partial local Google config should remain disabled instead of blocking startup: %v", err)
	}
	cfg.App.Environment = "production"
	cfg.App.HTTP.AllowedOrigins = []string{"https://app.example.com"}
	cfg.App.Auth.JWTSecret = strings.Repeat("j", 32)
	cfg.App.Observability.OpsToken = strings.Repeat("o", 24)
	cfg.App.Datasource.Password = strings.Repeat("d", 24)
	cfg.App.Datasource.SSLMode = "verify-full"
	if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "incomplete Google SSO") {
		t.Fatalf("expected partial production Google config rejection, got %v", err)
	}
	cfg = validConfigForTest()
	ApplyDefaults(&cfg)
	cfg.App.Auth.SSO.Google.ClientID = "client"
	cfg.App.Auth.SSO.Google.ClientSecret = strings.Repeat("s", 12)
	cfg.App.Auth.SSO.Google.CallbackURL = "http://127.0.0.1:18081/v1/auth/sso/google/callback"
	cfg.App.Auth.SSO.AllowedExtensionIDs = []string{"abcdefghijklmnopabcdefghijklmnop"}
	if err := validateConfig(cfg); err != nil {
		t.Fatalf("local Google SSO config rejected: %v", err)
	}
	cfg.App.Environment = "production"
	cfg.App.HTTP.AllowedOrigins = []string{"https://app.example.com"}
	cfg.App.Auth.JWTSecret = strings.Repeat("j", 32)
	cfg.App.Observability.OpsToken = strings.Repeat("o", 24)
	cfg.App.Datasource.Password = strings.Repeat("d", 24)
	cfg.App.Datasource.SSLMode = "verify-full"
	if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "HTTPS") {
		t.Fatalf("expected production HTTP callback rejection, got %v", err)
	}
}

func TestAppleSSOCallbackAlwaysRequiresHTTPSDomain(t *testing.T) {
	cfg := validConfigForTest()
	ApplyDefaults(&cfg)
	cfg.App.Auth.SSO.Apple.ClientID = "com.example.web"
	cfg.App.Auth.SSO.Apple.TeamID = "TEAM"
	cfg.App.Auth.SSO.Apple.KeyID = "KEY"
	cfg.App.Auth.SSO.Apple.PrivateKey = testApplePrivateKey(t)
	cfg.App.Auth.SSO.Apple.CallbackURL = "http://localhost:18081/v1/auth/sso/apple/callback"
	cfg.App.Auth.SSO.AllowedExtensionIDs = []string{"abcdefghijklmnopabcdefghijklmnop"}
	if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "HTTPS") {
		t.Fatalf("expected Apple HTTP callback rejection, got %v", err)
	}
	cfg.App.Auth.SSO.Apple.CallbackURL = "https://127.0.0.1/v1/auth/sso/apple/callback"
	if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "domain name") {
		t.Fatalf("expected Apple IP callback rejection, got %v", err)
	}
}

func TestApplyEnvReadsSSOProviderConfiguration(t *testing.T) {
	cfg := validConfigForTest()
	ApplyDefaults(&cfg)
	googleClientSecret := strings.Repeat("g", 24)
	t.Setenv("VADE_GOOGLE_CLIENT_ID", "google-client")
	t.Setenv("VADE_GOOGLE_CLIENT_SECRET", googleClientSecret)
	t.Setenv("VADE_GOOGLE_CALLBACK_URL", "https://api.example.com/v1/auth/sso/google/callback")
	t.Setenv("VADE_SSO_ATTEMPT_TTL_MINUTES", "12")
	t.Setenv("VADE_SSO_EXCHANGE_TTL_MINUTES", "3")
	t.Setenv("VADE_SSO_EXTENSION_IDS", "abcdefghijklmnopabcdefghijklmnop")
	if err := applyEnv(&cfg); err != nil {
		t.Fatal(err)
	}
	if cfg.App.Auth.SSO.Google.ClientID != "google-client" || cfg.App.Auth.SSO.Google.ClientSecret != googleClientSecret || cfg.App.Auth.SSO.AttemptTTLMinutes != 12 || cfg.App.Auth.SSO.ExchangeTTLMinutes != 3 || len(cfg.App.Auth.SSO.AllowedExtensionIDs) != 1 {
		t.Fatalf("SSO config=%+v", cfg.App.Auth.SSO)
	}
}

func TestApplyEnvReadsDatabasePoolControls(t *testing.T) {
	cfg := validConfigForTest()
	t.Setenv("VADE_DB_MAX_OPEN_CONNS", "40")
	t.Setenv("VADE_DB_MAX_IDLE_CONNS", "15")
	t.Setenv("VADE_DB_CONN_MAX_LIFETIME_MINUTES", "45")
	t.Setenv("VADE_DB_CONN_MAX_IDLE_TIME_MINUTES", "7")
	if err := applyEnv(&cfg); err != nil {
		t.Fatal(err)
	}
	if cfg.App.Datasource.MaxOpenConns != 40 || cfg.App.Datasource.MaxIdleConns != 15 || cfg.App.Datasource.ConnMaxLifetimeMinutes != 45 || cfg.App.Datasource.ConnMaxIdleTimeMinutes != 7 {
		t.Fatalf("datasource pool=%+v", cfg.App.Datasource)
	}
}

func TestValidateConfigRejectsInvalidDatabasePool(t *testing.T) {
	cfg := validConfigForTest()
	cfg.App.Datasource.MaxIdleConns = cfg.App.Datasource.MaxOpenConns + 1
	if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "database pool") {
		t.Fatalf("expected database pool rejection, got %v", err)
	}
}

func TestApplyEnvReadsDatabaseURLAndLetsSpecificDBEnvWin(t *testing.T) {
	cfg := validConfigForTest()
	t.Setenv("DATABASE_URL", "postgresql://dbuser:dbpass@db.example.com:6432/my%20vocabs?sslmode=require")
	t.Setenv("VADE_DB_HOST", "127.0.0.1")
	if err := applyEnv(&cfg); err != nil {
		t.Fatal(err)
	}
	if cfg.App.Datasource.Host != "127.0.0.1" || cfg.App.Datasource.Port != 6432 || cfg.App.Datasource.Database != "my vocabs" || cfg.App.Datasource.Username != "dbuser" || cfg.App.Datasource.Password != "dbpass" || cfg.App.Datasource.SSLMode != "require" {
		t.Fatalf("datasource=%+v", cfg.App.Datasource)
	}
}

func TestApplyEnvRejectsMalformedDatabaseURL(t *testing.T) {
	cfg := validConfigForTest()
	t.Setenv("DATABASE_URL", "mysql://user:pass@127.0.0.1/db")
	if err := applyEnv(&cfg); err == nil || !strings.Contains(err.Error(), "DATABASE_URL") {
		t.Fatalf("expected malformed DATABASE_URL error, got %v", err)
	}
}

func TestApplyEnvReadsEnrichmentControls(t *testing.T) {
	cfg := validConfigForTest()
	ApplyDefaults(&cfg)
	t.Setenv("VADE_ENRICH_TIMEOUT_MS", "2500")
	t.Setenv("VADE_ENRICH_CACHE_TTL_MINUTES", "90")
	t.Setenv("VADE_ENRICH_MAX_REQUESTS_PER_MINUTE", "42")
	t.Setenv("VADE_ENRICH_MAX_CONCURRENT_REQUESTS", "6")
	t.Setenv("VADE_ENRICH_WORKERS", "3")
	t.Setenv("VADE_ENRICH_DICTIONARY_BASE_URL", "https://dictionary.example.com/api")
	t.Setenv("VADE_ENRICH_TRANSLATION_BASE_URL", "https://translate.example.com/api")
	if err := applyEnv(&cfg); err != nil {
		t.Fatal(err)
	}
	if cfg.App.Enrichment.TimeoutMS != 2500 || cfg.App.Enrichment.CacheTTLMinutes != 90 || cfg.App.Enrichment.MaxRequestsPerMinute != 42 || cfg.App.Enrichment.MaxConcurrentRequests != 6 || cfg.App.Enrichment.Workers != 3 {
		t.Fatalf("enrichment config=%+v", cfg.App.Enrichment)
	}
}

func TestApplyEnvRejectsMalformedNumericConfiguration(t *testing.T) {
	for _, key := range []string{"DATABASE_URL", "VADE_ENV", "VADE_PORT", "VADE_DB_HOST", "VADE_DB_PORT", "VADE_DB_NAME", "VADE_DB_USER", "VADE_DB_PASSWORD", "VADE_DB_SSLMODE", "VADE_DB_MAX_OPEN_CONNS", "VADE_DB_MAX_IDLE_CONNS", "VADE_DB_CONN_MAX_LIFETIME_MINUTES", "VADE_DB_CONN_MAX_IDLE_TIME_MINUTES", "VADE_JWT_SECRET", "VADE_OPS_TOKEN", "VADE_CORS_ORIGINS", "VADE_TRUSTED_PROXIES", "VADE_AUTH_RATE_LIMIT_PER_MINUTE", "VADE_ENRICH_TIMEOUT_MS", "VADE_ENRICH_CACHE_TTL_MINUTES", "VADE_ENRICH_MAX_REQUESTS_PER_MINUTE", "VADE_ENRICH_MAX_CONCURRENT_REQUESTS", "VADE_ENRICH_WORKERS", "VADE_ENRICH_DICTIONARY_BASE_URL", "VADE_ENRICH_TRANSLATION_BASE_URL", "VADE_SSO_ATTEMPT_TTL_MINUTES", "VADE_SSO_EXCHANGE_TTL_MINUTES", "VADE_SSO_EXTENSION_IDS", "VADE_GOOGLE_CLIENT_ID", "VADE_GOOGLE_CLIENT_SECRET", "VADE_GOOGLE_CALLBACK_URL", "VADE_GOOGLE_AUTHORIZATION_URL", "VADE_GOOGLE_TOKEN_URL", "VADE_GOOGLE_JWKS_URL", "VADE_APPLE_CLIENT_ID", "VADE_APPLE_TEAM_ID", "VADE_APPLE_KEY_ID", "VADE_APPLE_PRIVATE_KEY", "VADE_APPLE_CALLBACK_URL", "VADE_APPLE_AUTHORIZATION_URL", "VADE_APPLE_TOKEN_URL", "VADE_APPLE_JWKS_URL"} {
		t.Setenv(key, "")
	}
	cfg := validConfigForTest()
	t.Setenv("VADE_AUTH_RATE_LIMIT_PER_MINUTE", "many")
	if err := applyEnv(&cfg); err == nil || !strings.Contains(err.Error(), "VADE_AUTH_RATE_LIMIT_PER_MINUTE") {
		t.Fatalf("expected malformed rate limit error, got %v", err)
	}
}

func testApplePrivateKey(t *testing.T) string {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	encoded, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		t.Fatal(err)
	}
	return string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: encoded}))
}

func TestReadingConfigUsesRightsSafeFallbackSources(t *testing.T) {
	cfg := validConfigForTest()
	cfg.App.Reading.Sources = nil
	sources := cfg.EffectiveReadingSources()
	if len(sources) != 2 || sources[0].ID != "federal-reserve" || sources[1].ID != "sec" {
		t.Fatalf("rights-safe fallback sources=%+v", sources)
	}
	for _, source := range sources {
		if !source.Enabled || source.RightsStatus != readingRightsPublicDomain || source.RightsReference == "" {
			t.Fatalf("unsafe fallback source=%+v", source)
		}
	}
}

func TestReadingConfigAcceptsMultipleBoundedSources(t *testing.T) {
	cfg := validConfigForTest()
	cfg.App.Reading.Sources = []ReadingSourceConfig{
		{ID: "cnbc", Type: "cnbc", Enabled: true, Publisher: "CNBC", FeedURL: "https://www.cnbc.com/feed", AllowedArticleHosts: []string{"cnbc.com"}, Language: "en", RightsStatus: readingRightsLicensed, RightsReference: "https://license.example.com/cnbc", TimeoutMS: 6000, CacheTTLMinutes: 15, MaxItems: 24},
		{ID: "wire", Type: "rss", Enabled: true, Publisher: "Example Wire", FeedURL: "https://feeds.example.com/news.xml", AllowedArticleHosts: []string{"example.com"}, Language: "en", RightsStatus: readingRightsPermissionGranted, RightsReference: "https://license.example.com/wire", TimeoutMS: 5000, CacheTTLMinutes: 10, MaxItems: 20},
	}
	if err := validateConfig(cfg); err != nil {
		t.Fatalf("multi-source config rejected: %v", err)
	}
	cfg.App.Reading.Sources[1].ID = "cnbc"
	if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "duplicate reading source") {
		t.Fatalf("expected duplicate source rejection, got %v", err)
	}
}

func TestLegacyCNBCEnvOverridesExplicitCNBCSource(t *testing.T) {
	cfg := validConfigForTest()
	cfg.App.Reading.Sources = []ReadingSourceConfig{{ID: "cnbc", Type: "cnbc", Enabled: false, Publisher: "CNBC", FeedURL: "https://old.example/feed", AllowedArticleHosts: []string{"cnbc.com"}, Language: "en", RightsStatus: readingRightsRestricted, RightsReference: "https://www.nbcuniversal.com/terms", TimeoutMS: 6000, CacheTTLMinutes: 15, MaxItems: 24}}
	t.Setenv("VADE_READING_CNBC_FEED_URL", "https://www.cnbc.com/new-feed")
	if err := applyEnv(&cfg); err != nil {
		t.Fatal(err)
	}
	if cfg.App.Reading.CNBCFeedURL != "https://www.cnbc.com/new-feed" || cfg.App.Reading.Sources[0].FeedURL != "https://www.cnbc.com/new-feed" {
		t.Fatalf("reading config=%+v", cfg.App.Reading)
	}
}

func TestReadingSemanticDefaultsRemainDisabledAndUncalibrated(t *testing.T) {
	cfg := validConfigForTest()
	ApplyDefaults(&cfg)
	semantic := cfg.App.Reading.Semantic
	if semantic.Enabled || semantic.Mode != "shadow" || semantic.Provider != "openai" || semantic.Model != "text-embedding-3-small" {
		t.Fatalf("semantic defaults=%+v", semantic)
	}
	if semantic.ModelVersion != "" || semantic.SimilarityThreshold != 0 || semantic.OpenAIAPIKey != "" {
		t.Fatalf("semantic defaults unexpectedly calibrated/secret-bearing=%+v", semantic)
	}
	if err := validateConfig(cfg); err != nil {
		t.Fatalf("disabled semantic config rejected: %v", err)
	}
}

func TestReadingSemanticEnabledRequiresVersionThresholdAndSecret(t *testing.T) {
	cfg := validConfigForTest()
	ApplyDefaults(&cfg)
	cfg.App.Reading.Semantic.Enabled = true
	if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "modelVersion") {
		t.Fatalf("expected modelVersion requirement, got %v", err)
	}
	cfg.App.Reading.Semantic.ModelVersion = "text-embedding-3-small-calibration-2026-08"
	if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "similarityThreshold") {
		t.Fatalf("expected threshold requirement, got %v", err)
	}
	cfg.App.Reading.Semantic.SimilarityThreshold = 0.91
	if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "API key") {
		t.Fatalf("expected API key requirement, got %v", err)
	}
	cfg.App.Reading.Semantic.OpenAIAPIKey = "test-only-secret"
	if err := validateConfig(cfg); err != nil {
		t.Fatalf("enabled semantic config rejected: %v", err)
	}
}

func TestReadingSemanticEnvironmentOverrides(t *testing.T) {
	cfg := validConfigForTest()
	ApplyDefaults(&cfg)
	t.Setenv("VADE_READING_SEMANTIC_ENABLED", "true")
	t.Setenv("VADE_READING_SEMANTIC_MODEL_VERSION", "fixture-v2")
	t.Setenv("VADE_READING_SEMANTIC_SIMILARITY_THRESHOLD", "0.93")
	t.Setenv("VADE_READING_SEMANTIC_OPENAI_API_KEY", "env-secret")
	t.Setenv("VADE_READING_SEMANTIC_DIMENSIONS", "512")
	if err := applyEnv(&cfg); err != nil {
		t.Fatal(err)
	}
	semantic := cfg.App.Reading.Semantic
	if !semantic.Enabled || semantic.ModelVersion != "fixture-v2" || semantic.SimilarityThreshold != 0.93 || semantic.OpenAIAPIKey != "env-secret" || semantic.Dimensions != 512 {
		t.Fatalf("semantic env=%+v", semantic)
	}
}

func TestProductionReadingSemanticEndpointRequiresHTTPS(t *testing.T) {
	cfg := validConfigForTest()
	ApplyDefaults(&cfg)
	cfg.App.Environment = "production"
	cfg.App.HTTP.AllowedOrigins = []string{"https://app.example.com"}
	cfg.App.Auth.JWTSecret = "0123456789abcdef0123456789abcdef"
	cfg.App.Observability.OpsToken = "ops-token-0123456789abcdef"
	cfg.App.Datasource.Password = "production-db-password"
	cfg.App.Datasource.SSLMode = "verify-full"
	cfg.App.Reading.Semantic.Enabled = true
	cfg.App.Reading.Semantic.ModelVersion = "fixture-v1"
	cfg.App.Reading.Semantic.SimilarityThreshold = 0.91
	cfg.App.Reading.Semantic.OpenAIAPIKey = "test-secret"
	cfg.App.Reading.Semantic.Endpoint = "http://semantic.example.com/v1/embeddings"
	if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "semantic endpoint must use HTTPS") {
		t.Fatalf("expected semantic HTTPS rejection, got %v", err)
	}
}

func TestReadingSemanticActiveRequiresCalibratedTopicThreshold(t *testing.T) {
	cfg := validConfigForTest()
	ApplyDefaults(&cfg)
	cfg.App.Reading.Semantic.Enabled = true
	cfg.App.Reading.Semantic.Mode = "active"
	cfg.App.Reading.Semantic.ModelVersion = "fixture-v1"
	cfg.App.Reading.Semantic.SimilarityThreshold = 0.91
	cfg.App.Reading.Semantic.OpenAIAPIKey = "test-secret"
	if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "topicSimilarityThreshold") {
		t.Fatalf("expected active topic threshold requirement, got %v", err)
	}
	cfg.App.Reading.Semantic.TopicSimilarityThreshold = 0.84
	if err := validateConfig(cfg); err != nil {
		t.Fatalf("calibrated active semantic config rejected: %v", err)
	}
}

func TestReadingTopicThresholdEnvironmentOverride(t *testing.T) {
	cfg := validConfigForTest()
	ApplyDefaults(&cfg)
	t.Setenv("VADE_READING_TOPIC_SIMILARITY_THRESHOLD", "0.87")
	if err := applyEnv(&cfg); err != nil {
		t.Fatal(err)
	}
	if cfg.App.Reading.Semantic.TopicSimilarityThreshold != 0.87 {
		t.Fatalf("topic threshold=%v", cfg.App.Reading.Semantic.TopicSimilarityThreshold)
	}
}

func TestReadingExpressionDefaultsRemainDisabledShadow(t *testing.T) {
	cfg := validConfigForTest()
	ApplyDefaults(&cfg)
	expressions := cfg.App.Reading.Expressions
	if expressions.Enabled || expressions.Mode != "shadow" || expressions.MaxCandidates != 192 || expressions.MaxArticleCandidates != 40 || expressions.MaxArticleSuggestions != 8 || expressions.MaxTopicSuggestions != 12 {
		t.Fatalf("expression defaults=%+v", expressions)
	}
	if err := validateConfig(cfg); err != nil {
		t.Fatalf("disabled expressions rejected: %v", err)
	}
}

func TestReadingExpressionsRequireSemanticButHaveIndependentRolloutMode(t *testing.T) {
	cfg := validConfigForTest()
	ApplyDefaults(&cfg)
	cfg.App.Reading.Expressions.Enabled = true
	cfg.App.Reading.Expressions.Mode = "active"
	if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "require semantic embeddings") {
		t.Fatalf("expected semantic requirement, got %v", err)
	}
	cfg.App.Reading.Semantic.Enabled = true
	cfg.App.Reading.Semantic.Mode = "shadow"
	cfg.App.Reading.Semantic.ModelVersion = "fixture-v1"
	cfg.App.Reading.Semantic.SimilarityThreshold = 0.91
	cfg.App.Reading.Semantic.OpenAIAPIKey = "test-secret"
	// Topic threshold deliberately remains zero: expression active rollout must
	// not force topic clustering active.
	if err := validateConfig(cfg); err != nil {
		t.Fatalf("independent expression active rollout rejected: %v", err)
	}
}

func TestReadingExpressionConfigRejectsInvalidModeAndLimits(t *testing.T) {
	cfg := validConfigForTest()
	ApplyDefaults(&cfg)
	cfg.App.Reading.Semantic.Enabled = true
	cfg.App.Reading.Semantic.ModelVersion = "fixture-v1"
	cfg.App.Reading.Semantic.SimilarityThreshold = 0.91
	cfg.App.Reading.Semantic.OpenAIAPIKey = "test-secret"
	cfg.App.Reading.Expressions.Enabled = true
	cfg.App.Reading.Expressions.Mode = "maybe"
	if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "expressions mode") {
		t.Fatalf("expected expression mode rejection, got %v", err)
	}
	cfg.App.Reading.Expressions.Mode = "shadow"
	cfg.App.Reading.Expressions.MaxArticleCandidates = 10
	cfg.App.Reading.Expressions.MaxArticleSuggestions = 11
	if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "suggestions cannot exceed") {
		t.Fatalf("expected expression limit rejection, got %v", err)
	}
}

func TestReadingExpressionEnvironmentOverrides(t *testing.T) {
	cfg := validConfigForTest()
	ApplyDefaults(&cfg)
	t.Setenv("VADE_READING_EXPRESSIONS_ENABLED", "true")
	t.Setenv("VADE_READING_EXPRESSIONS_MODE", "active")
	t.Setenv("VADE_READING_EXPRESSIONS_MAX_CANDIDATES", "128")
	t.Setenv("VADE_READING_EXPRESSIONS_MAX_ARTICLE_CANDIDATES", "48")
	t.Setenv("VADE_READING_EXPRESSIONS_MAX_ARTICLE_SUGGESTIONS", "7")
	t.Setenv("VADE_READING_EXPRESSIONS_MAX_TOPIC_SUGGESTIONS", "11")
	if err := applyEnv(&cfg); err != nil {
		t.Fatal(err)
	}
	expressions := cfg.App.Reading.Expressions
	if !expressions.Enabled || expressions.Mode != "active" || expressions.MaxCandidates != 128 || expressions.MaxArticleCandidates != 48 || expressions.MaxArticleSuggestions != 7 || expressions.MaxTopicSuggestions != 11 {
		t.Fatalf("expression env=%+v", expressions)
	}
}

func TestReadingMemoryDefaultsRemainDisabledAndBounded(t *testing.T) {
	cfg := validConfigForTest()
	ApplyDefaults(&cfg)
	memory := cfg.App.Reading.Memory
	if memory.Enabled || memory.SimilarityThreshold != 0 || memory.WindowDays != 7 || memory.RetentionDays != 35 || memory.MaxIdentities != 256 || memory.TimeoutMS != 2000 {
		t.Fatalf("memory defaults=%+v", memory)
	}
	if err := validateConfig(cfg); err != nil {
		t.Fatalf("disabled memory rejected: %v", err)
	}
}

func TestReadingMemoryRequiresActiveSemanticAndCalibratedThreshold(t *testing.T) {
	cfg := validConfigForTest()
	ApplyDefaults(&cfg)
	cfg.App.Reading.Memory.Enabled = true
	if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "requires semantic mode active") {
		t.Fatalf("expected semantic active requirement, got %v", err)
	}
	cfg.App.Reading.Semantic.Enabled = true
	cfg.App.Reading.Semantic.Mode = "active"
	cfg.App.Reading.Semantic.ModelVersion = "fixture-v1"
	cfg.App.Reading.Semantic.SimilarityThreshold = 0.91
	cfg.App.Reading.Semantic.TopicSimilarityThreshold = 0.84
	cfg.App.Reading.Semantic.OpenAIAPIKey = "test-secret"
	if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "memory similarityThreshold") {
		t.Fatalf("expected memory threshold requirement, got %v", err)
	}
	cfg.App.Reading.Memory.SimilarityThreshold = 0.88
	if err := validateConfig(cfg); err != nil {
		t.Fatalf("valid memory config rejected: %v", err)
	}
}

func TestReadingMemoryRejectsInvalidRetentionWindow(t *testing.T) {
	cfg := validConfigForTest()
	ApplyDefaults(&cfg)
	cfg.App.Reading.Semantic.Enabled = true
	cfg.App.Reading.Semantic.Mode = "active"
	cfg.App.Reading.Semantic.ModelVersion = "fixture-v1"
	cfg.App.Reading.Semantic.SimilarityThreshold = 0.91
	cfg.App.Reading.Semantic.TopicSimilarityThreshold = 0.84
	cfg.App.Reading.Semantic.OpenAIAPIKey = "test-secret"
	cfg.App.Reading.Memory.Enabled = true
	cfg.App.Reading.Memory.SimilarityThreshold = 0.88
	cfg.App.Reading.Memory.WindowDays = 14
	cfg.App.Reading.Memory.RetentionDays = 7
	if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "topic memory limits") {
		t.Fatalf("expected memory retention/window rejection, got %v", err)
	}
}

func TestReadingMemoryEnvironmentOverrides(t *testing.T) {
	cfg := validConfigForTest()
	ApplyDefaults(&cfg)
	t.Setenv("VADE_READING_MEMORY_ENABLED", "true")
	t.Setenv("VADE_READING_MEMORY_SIMILARITY_THRESHOLD", "0.89")
	t.Setenv("VADE_READING_MEMORY_WINDOW_DAYS", "9")
	t.Setenv("VADE_READING_MEMORY_RETENTION_DAYS", "42")
	t.Setenv("VADE_READING_MEMORY_MAX_IDENTITIES", "300")
	t.Setenv("VADE_READING_MEMORY_TIMEOUT_MS", "2500")
	if err := applyEnv(&cfg); err != nil {
		t.Fatal(err)
	}
	memory := cfg.App.Reading.Memory
	if !memory.Enabled || memory.SimilarityThreshold != 0.89 || memory.WindowDays != 9 || memory.RetentionDays != 42 || memory.MaxIdentities != 300 || memory.TimeoutMS != 2500 {
		t.Fatalf("memory env=%+v", memory)
	}
}

func TestDefaultConfigHasCapabilityAwareReadingSourceCatalog(t *testing.T) {
	data, err := os.ReadFile("default.yaml")
	if err != nil {
		t.Fatal(err)
	}
	var cfg Config
	if err := yaml.Unmarshal(data, &cfg); err != nil {
		t.Fatal(err)
	}
	ApplyDefaults(&cfg)
	if err := validateConfig(cfg); err != nil {
		t.Fatalf("default config invalid: %v", err)
	}
	sources := cfg.EffectiveReadingSources()
	if len(sources) != 5 {
		t.Fatalf("default reading source catalog=%+v", sources)
	}
	want := map[string]struct {
		publisher string
		feedHost  string
		enabled   bool
		learning  bool
		external  bool
	}{
		"cnbc":            {publisher: "CNBC", feedHost: "www.cnbc.com", enabled: true, learning: true, external: false},
		"federal-reserve": {publisher: "Board of Governors of the Federal Reserve System", feedHost: "www.federalreserve.gov", enabled: true, learning: true, external: true},
		"sec":             {publisher: "U.S. SEC", feedHost: "www.sec.gov", enabled: true, learning: true, external: true},
		"bbc-world":       {publisher: "BBC News", feedHost: "feeds.bbci.co.uk", enabled: true, learning: true, external: false},
		"aljazeera":       {publisher: "Al Jazeera English", feedHost: "www.aljazeera.com", enabled: true, learning: true, external: false},
	}
	enabledPublishers := map[string]struct{}{}
	for _, source := range sources {
		expected, ok := want[source.ID]
		if !ok {
			t.Fatalf("unexpected source=%+v", source)
		}
		parsed, err := url.Parse(source.FeedURL)
		if err != nil {
			t.Fatal(err)
		}
		if source.Enabled != expected.enabled || source.Publisher != expected.publisher || parsed.Hostname() != expected.feedHost || source.Language != "en" || len(source.AllowedArticleHosts) == 0 {
			t.Fatalf("source=%+v", source)
		}
		if !source.HasCapability(readingCapabilityDisplayExcerpt) || source.HasCapability(readingCapabilityLocalLearning) != expected.learning {
			t.Fatalf("source capabilities=%+v", source)
		}
		if source.HasCapability(readingCapabilityExternalSemantic) != expected.external {
			t.Fatalf("source external semantic capability=%+v", source)
		}
		if source.Enabled {
			enabledPublishers[source.Publisher] = struct{}{}
		}
	}
	if len(enabledPublishers) != 5 {
		t.Fatalf("all configured reader sources should be enabled: %+v", sources)
	}
}

func TestReadingConfigAllowsReaderOnlyRestrictedOrUnverifiedSources(t *testing.T) {
	for _, status := range []string{readingRightsRestricted, readingRightsUnverified} {
		cfg := validConfigForTest()
		cfg.App.Reading.Sources = []ReadingSourceConfig{{
			ID: "publisher", Type: "rss", Enabled: true, Publisher: "Publisher",
			FeedURL: "https://feeds.example.com/rss.xml", AllowedArticleHosts: []string{"example.com"}, Language: "en",
			RightsStatus: status, RightsReference: "https://example.com/terms", Capabilities: []string{readingCapabilityDisplayExcerpt}, TimeoutMS: 6000, CacheTTLMinutes: 15, MaxItems: 24,
		}}
		if err := validateConfig(cfg); err != nil {
			t.Fatalf("reader-only source with rights status %q rejected: %v", status, err)
		}
	}
}

func TestReadingConfigAllowsLocalLearningForRestrictedOrUnverifiedSources(t *testing.T) {
	for _, status := range []string{readingRightsRestricted, readingRightsUnverified} {
		cfg := validConfigForTest()
		cfg.App.Reading.Sources = []ReadingSourceConfig{{
			ID: "publisher", Type: "rss", Enabled: true, Publisher: "Publisher",
			FeedURL: "https://feeds.example.com/rss.xml", AllowedArticleHosts: []string{"example.com"}, Language: "en",
			RightsStatus: status, RightsReference: "https://example.com/terms", Capabilities: []string{readingCapabilityDisplayExcerpt, readingCapabilityLocalLearning}, TimeoutMS: 6000, CacheTTLMinutes: 15, MaxItems: 24,
		}}
		if err := validateConfig(cfg); err != nil {
			t.Fatalf("local learning source with rights status %q rejected: %v", status, err)
		}
	}
}

func TestReadingConfigRejectsExternalSemanticForRestrictedOrUnverifiedSources(t *testing.T) {
	for _, status := range []string{readingRightsRestricted, readingRightsUnverified} {
		cfg := validConfigForTest()
		cfg.App.Reading.Sources = []ReadingSourceConfig{{
			ID: "publisher", Type: "rss", Enabled: true, Publisher: "Publisher",
			FeedURL: "https://feeds.example.com/rss.xml", AllowedArticleHosts: []string{"example.com"}, Language: "en",
			RightsStatus: status, RightsReference: "https://example.com/terms", Capabilities: []string{readingCapabilityDisplayExcerpt, readingCapabilityLocalLearning, readingCapabilityExternalSemantic}, TimeoutMS: 6000, CacheTTLMinutes: 15, MaxItems: 24,
		}}
		if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "external semantic analysis") {
			t.Fatalf("external semantic source with rights status %q err=%v", status, err)
		}
	}
}

func TestReadingConfigRejectsUnknownCapability(t *testing.T) {
	cfg := validConfigForTest()
	cfg.App.Reading.Sources = []ReadingSourceConfig{{
		ID: "publisher", Type: "rss", Enabled: true, Publisher: "Publisher",
		FeedURL: "https://feeds.example.com/rss.xml", AllowedArticleHosts: []string{"example.com"}, Language: "en",
		RightsStatus: readingRightsPublicDomain, RightsReference: "https://example.com/terms", Capabilities: []string{"magic-analysis"}, TimeoutMS: 6000, CacheTTLMinutes: 15, MaxItems: 24,
	}}
	if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "invalid reading capability") {
		t.Fatalf("unknown capability err=%v", err)
	}
}
