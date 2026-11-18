package config

import (
	"os"
	"strings"
	"testing"

	"gopkg.in/yaml.v3"
)

func webConfigForTest() Config {
	cfg := validConfigForTest()
	cfg.App.Web.Enabled = true
	cfg.App.Web.PublicURL = "http://localhost:18081"
	return cfg
}

func TestWebConfigDisabledSkipsValidation(t *testing.T) {
	cfg := validConfigForTest()
	cfg.App.Web.PublicURL = "not a url"
	if err := validateConfig(cfg); err != nil {
		t.Fatalf("disabled web config should not be validated: %v", err)
	}
	if got := cfg.App.Web.EffectiveOrigins(); got != nil {
		t.Fatalf("disabled web must not allow origins, got %v", got)
	}
}

func TestWebConfigEffectiveOriginsDefaultToPublicURL(t *testing.T) {
	cfg := webConfigForTest()
	if err := validateConfig(cfg); err != nil {
		t.Fatal(err)
	}
	got := cfg.App.Web.EffectiveOrigins()
	if len(got) != 1 || got[0] != "http://localhost:18081" {
		t.Fatalf("origins=%v", got)
	}
	cfg.App.Web.Origins = []string{"http://localhost:18081", "http://localhost:5173"}
	if got := cfg.App.Web.EffectiveOrigins(); len(got) != 2 {
		t.Fatalf("explicit origins=%v", got)
	}
}

func TestWebConfigRejectsNonCanonicalOrigins(t *testing.T) {
	for _, origin := range []string{
		"", "localhost:18081", "http://localhost:18081/", "http://localhost:18081/app",
		"http://localhost:18081?x=1", "http://localhost:18081#f", "http://user@localhost:18081",
		"ftp://localhost", "chrome-extension://abcdefghijklmnopabcdefghijklmnop", "http://LOCALHOST:18081",
	} {
		cfg := webConfigForTest()
		cfg.App.Web.PublicURL = origin
		if err := validateConfig(cfg); err == nil {
			t.Errorf("public URL %q should be rejected", origin)
		}
		cfg = webConfigForTest()
		cfg.App.Web.Origins = []string{origin}
		if err := validateConfig(cfg); err == nil {
			t.Errorf("origin %q should be rejected", origin)
		}
	}
}

func TestWebConfigRejectsDuplicateOrigins(t *testing.T) {
	cfg := webConfigForTest()
	cfg.App.Web.Origins = []string{"http://localhost:5173", "http://localhost:5173"}
	if err := validateConfig(cfg); err == nil || !strings.Contains(err.Error(), "duplicate") {
		t.Fatalf("expected duplicate error, got %v", err)
	}
}

func TestWebConfigProductionRequiresHTTPSDomain(t *testing.T) {
	base := productionConfigForWebTest()
	if err := validateConfig(base); err != nil {
		t.Fatalf("valid production web config rejected: %v", err)
	}
	for name, mutate := range map[string]func(*Config){
		"http public URL":    func(c *Config) { c.App.Web.PublicURL = "http://vade.example" },
		"localhost origin":   func(c *Config) { c.App.Web.Origins = []string{"https://localhost:5173"} },
		"ip public URL":      func(c *Config) { c.App.Web.PublicURL = "https://127.0.0.1" },
		"dev origin in prod": func(c *Config) { c.App.Web.Origins = []string{"https://vade.example", "http://localhost:5173"} },
	} {
		cfg := productionConfigForWebTest()
		mutate(&cfg)
		if err := validateConfig(cfg); err == nil {
			t.Errorf("%s should be rejected in production", name)
		}
	}
}

func TestApplyEnvReadsWebConfiguration(t *testing.T) {
	t.Setenv("VADE_WEB_ENABLED", "true")
	t.Setenv("VADE_WEB_PUBLIC_URL", "https://vade.example")
	t.Setenv("VADE_WEB_ORIGINS", "https://vade.example, https://www.vade.example")
	t.Setenv("VADE_WEB_DIR", "")
	cfg := validConfigForTest()
	cfg.App.Web.Dir = "../../frontend/dist/web"
	if err := applyEnv(&cfg); err != nil {
		t.Fatal(err)
	}
	web := cfg.App.Web
	if !web.Enabled || web.PublicURL != "https://vade.example" || len(web.Origins) != 2 || web.Origins[1] != "https://www.vade.example" || web.Dir != "" {
		t.Fatalf("web=%+v", web)
	}
	t.Setenv("VADE_WEB_ENABLED", "maybe")
	if err := applyEnv(&cfg); err == nil {
		t.Fatal("malformed VADE_WEB_ENABLED should fail")
	}
}

func TestDefaultConfigEnablesLocalWeb(t *testing.T) {
	data, err := os.ReadFile("default.yaml")
	if err != nil {
		t.Fatal(err)
	}
	var cfg Config
	if err := yaml.Unmarshal(data, &cfg); err != nil {
		t.Fatal(err)
	}
	web := cfg.App.Web
	if !web.Enabled || web.PublicURL != "http://localhost:18081" || web.Dir == "" {
		t.Fatalf("default web=%+v", web)
	}
	if err := validateWebConfig(cfg); err != nil {
		t.Fatal(err)
	}
}

func TestProductionExampleKeepsWebDisabledUntilEmbedded(t *testing.T) {
	data, err := os.ReadFile("production.example.yaml")
	if err != nil {
		t.Fatal(err)
	}
	var cfg Config
	if err := yaml.Unmarshal(data, &cfg); err != nil {
		t.Fatal(err)
	}
	if cfg.App.Web.Enabled || cfg.App.Web.Dir != "" {
		t.Fatalf("production example web=%+v", cfg.App.Web)
	}
}

func productionConfigForWebTest() Config {
	cfg := validConfigForTest()
	cfg.App.Environment = "production"
	cfg.App.HTTP.AllowedOrigins = []string{"chrome-extension://abcdefghijklmnopabcdefghijklmnop"}
	cfg.App.Auth.JWTSecret = strings.Repeat("s", 40)
	cfg.App.Observability.OpsToken = strings.Repeat("o", 32)
	cfg.App.Datasource.Password = "strong-production-password"
	cfg.App.Datasource.SSLMode = "verify-full"
	cfg.App.Enrichment.DictionaryBaseURL = "https://dictionary.example/"
	cfg.App.Enrichment.TranslationBaseURL = "https://translation.example/"
	cfg.App.Web.Enabled = true
	cfg.App.Web.PublicURL = "https://vade.example"
	return cfg
}
