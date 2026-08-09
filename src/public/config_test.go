package main

import (
	"strings"
	"testing"
)

func validConfigForTest() Config {
	var cfg Config
	cfg.App.Name = "test"
	cfg.App.Environment = "local"
	cfg.App.Port = 18081
	cfg.App.HTTP.AllowedOrigins = []string{"*"}
	cfg.App.HTTP.AuthRateLimitPerMinute = 30
	cfg.App.Datasource.Host = "127.0.0.1"
	cfg.App.Datasource.Port = 5432
	cfg.App.Datasource.Database = "vade"
	cfg.App.Datasource.Username = "vade"
	cfg.App.Datasource.SSLMode = "disable"
	cfg.App.Auth.JWTSecret = "local-test-secret"
	cfg.App.Auth.AccessTokenTTLMinutes = 60
	cfg.App.Auth.RefreshTokenTTLMinutes = 7200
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

func TestApplyEnvRejectsMalformedNumericConfiguration(t *testing.T) {
	for _, key := range []string{"VADE_ENV", "VADE_PORT", "VADE_DB_HOST", "VADE_DB_PORT", "VADE_DB_NAME", "VADE_DB_USER", "VADE_DB_PASSWORD", "VADE_DB_SSLMODE", "VADE_JWT_SECRET", "VADE_OPS_TOKEN", "VADE_CORS_ORIGINS", "VADE_TRUSTED_PROXIES", "VADE_AUTH_RATE_LIMIT_PER_MINUTE"} {
		t.Setenv(key, "")
	}
	cfg := validConfigForTest()
	t.Setenv("VADE_AUTH_RATE_LIMIT_PER_MINUTE", "many")
	if err := applyEnv(&cfg); err == nil || !strings.Contains(err.Error(), "VADE_AUTH_RATE_LIMIT_PER_MINUTE") {
		t.Fatalf("expected malformed rate limit error, got %v", err)
	}
}
