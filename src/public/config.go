package main

import (
	"fmt"
	"net"
	"net/url"
	"os"
	"strconv"
	"strings"

	"gopkg.in/yaml.v3"
)

type Config struct {
	App struct {
		Name        string `yaml:"name"`
		Environment string `yaml:"environment"`
		Port        int    `yaml:"port"`
		HTTP        struct {
			AllowedOrigins         []string `yaml:"allowedOrigins"`
			TrustedProxies         []string `yaml:"trustedProxies"`
			AuthRateLimitPerMinute int      `yaml:"authRateLimitPerMinute"`
		} `yaml:"http"`
		Observability struct {
			OpsToken string `yaml:"opsToken"`
		} `yaml:"observability"`
		Enrichment struct {
			DictionaryBaseURL    string `yaml:"dictionaryBaseUrl"`
			TranslationBaseURL   string `yaml:"translationBaseUrl"`
			TimeoutMS            int    `yaml:"timeoutMs"`
			CacheTTLMinutes      int    `yaml:"cacheTtlMinutes"`
			MaxRequestsPerMinute int    `yaml:"maxRequestsPerMinute"`
		} `yaml:"enrichment"`
		Datasource struct {
			Host     string `yaml:"host"`
			Port     int    `yaml:"port"`
			Database string `yaml:"database"`
			Username string `yaml:"username"`
			Password string `yaml:"password"`
			SSLMode  string `yaml:"sslmode"`
		} `yaml:"datasource"`
		Auth struct {
			JWTSecret              string `yaml:"jwtSecret"`
			AccessTokenTTLMinutes  int    `yaml:"accessTokenTtlMinutes"`
			RefreshTokenTTLMinutes int    `yaml:"refreshTokenTtlMinutes"`
		} `yaml:"auth"`
	} `yaml:"app"`
}

func loadConfig() (Config, error) {
	var cfg Config
	configRoot, err := os.OpenRoot("config")
	if err != nil {
		return cfg, err
	}
	defer configRoot.Close()
	for _, name := range []string{"default.yaml", "local.yaml"} {
		data, err := configRoot.ReadFile(name)
		if err != nil {
			if os.IsNotExist(err) && name == "local.yaml" {
				continue
			}
			return cfg, err
		}
		if err := yaml.Unmarshal(data, &cfg); err != nil {
			return cfg, fmt.Errorf("load %s: %w", name, err)
		}
	}
	applyConfigDefaults(&cfg)
	if err := applyEnv(&cfg); err != nil {
		return cfg, err
	}
	if err := validateConfig(cfg); err != nil {
		return cfg, err
	}
	return cfg, nil
}

func applyConfigDefaults(cfg *Config) {
	if strings.TrimSpace(cfg.App.Environment) == "" {
		cfg.App.Environment = "local"
	}
	if len(cfg.App.HTTP.AllowedOrigins) == 0 {
		cfg.App.HTTP.AllowedOrigins = []string{"*"}
	}
	if cfg.App.HTTP.AuthRateLimitPerMinute == 0 {
		cfg.App.HTTP.AuthRateLimitPerMinute = 30
	}
	if strings.TrimSpace(cfg.App.Datasource.SSLMode) == "" {
		cfg.App.Datasource.SSLMode = "disable"
	}
	if strings.TrimSpace(cfg.App.Enrichment.DictionaryBaseURL) == "" {
		cfg.App.Enrichment.DictionaryBaseURL = "https://api.dictionaryapi.dev/api/v2/entries/en/"
	}
	if strings.TrimSpace(cfg.App.Enrichment.TranslationBaseURL) == "" {
		cfg.App.Enrichment.TranslationBaseURL = "https://api.mymemory.translated.net/get"
	}
	if cfg.App.Enrichment.TimeoutMS == 0 {
		cfg.App.Enrichment.TimeoutMS = 8000
	}
	if cfg.App.Enrichment.CacheTTLMinutes == 0 {
		cfg.App.Enrichment.CacheTTLMinutes = 360
	}
	if cfg.App.Enrichment.MaxRequestsPerMinute == 0 {
		cfg.App.Enrichment.MaxRequestsPerMinute = 120
	}
}

func applyEnv(cfg *Config) error {
	if v := strings.TrimSpace(os.Getenv("DATABASE_URL")); v != "" {
		if err := applyDatabaseURL(cfg, v); err != nil {
			return err
		}
	}
	if v := strings.TrimSpace(os.Getenv("VADE_ENV")); v != "" {
		cfg.App.Environment = strings.ToLower(v)
	}
	if v := strings.TrimSpace(os.Getenv("VADE_PORT")); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil {
			return fmt.Errorf("invalid VADE_PORT: %w", err)
		}
		cfg.App.Port = n
	}
	if v := os.Getenv("VADE_DB_HOST"); v != "" {
		cfg.App.Datasource.Host = v
	}
	if v := strings.TrimSpace(os.Getenv("VADE_DB_PORT")); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil {
			return fmt.Errorf("invalid VADE_DB_PORT: %w", err)
		}
		cfg.App.Datasource.Port = n
	}
	if v := os.Getenv("VADE_DB_NAME"); v != "" {
		cfg.App.Datasource.Database = v
	}
	if v := os.Getenv("VADE_DB_USER"); v != "" {
		cfg.App.Datasource.Username = v
	}
	if v := os.Getenv("VADE_DB_PASSWORD"); v != "" {
		cfg.App.Datasource.Password = v
	}
	if v := strings.TrimSpace(os.Getenv("VADE_DB_SSLMODE")); v != "" {
		cfg.App.Datasource.SSLMode = strings.ToLower(v)
	}
	if v := os.Getenv("VADE_JWT_SECRET"); v != "" {
		cfg.App.Auth.JWTSecret = v
	}
	if v := os.Getenv("VADE_OPS_TOKEN"); v != "" {
		cfg.App.Observability.OpsToken = strings.TrimSpace(v)
	}
	if v := strings.TrimSpace(os.Getenv("VADE_CORS_ORIGINS")); v != "" {
		cfg.App.HTTP.AllowedOrigins = splitCSV(v)
	}
	if v := strings.TrimSpace(os.Getenv("VADE_TRUSTED_PROXIES")); v != "" {
		cfg.App.HTTP.TrustedProxies = splitCSV(v)
	}
	if v := strings.TrimSpace(os.Getenv("VADE_AUTH_RATE_LIMIT_PER_MINUTE")); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil {
			return fmt.Errorf("invalid VADE_AUTH_RATE_LIMIT_PER_MINUTE: %w", err)
		}
		cfg.App.HTTP.AuthRateLimitPerMinute = n
	}
	if v := strings.TrimSpace(os.Getenv("VADE_ENRICH_DICTIONARY_BASE_URL")); v != "" {
		cfg.App.Enrichment.DictionaryBaseURL = v
	}
	if v := strings.TrimSpace(os.Getenv("VADE_ENRICH_TRANSLATION_BASE_URL")); v != "" {
		cfg.App.Enrichment.TranslationBaseURL = v
	}
	if err := applyPositiveIntEnv("VADE_ENRICH_TIMEOUT_MS", &cfg.App.Enrichment.TimeoutMS); err != nil {
		return err
	}
	if err := applyPositiveIntEnv("VADE_ENRICH_CACHE_TTL_MINUTES", &cfg.App.Enrichment.CacheTTLMinutes); err != nil {
		return err
	}
	if err := applyPositiveIntEnv("VADE_ENRICH_MAX_REQUESTS_PER_MINUTE", &cfg.App.Enrichment.MaxRequestsPerMinute); err != nil {
		return err
	}
	return nil
}

func applyDatabaseURL(cfg *Config, raw string) error {
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "postgres" && u.Scheme != "postgresql") || u.Hostname() == "" {
		return fmt.Errorf("invalid DATABASE_URL")
	}
	port := 5432
	if rawPort := u.Port(); rawPort != "" {
		port, err = strconv.Atoi(rawPort)
		if err != nil || port < 1 || port > 65535 {
			return fmt.Errorf("invalid DATABASE_URL port")
		}
	}
	database := strings.TrimPrefix(u.EscapedPath(), "/")
	if decoded, decodeErr := url.PathUnescape(database); decodeErr == nil {
		database = decoded
	} else {
		return fmt.Errorf("invalid DATABASE_URL database")
	}
	username := ""
	password := ""
	if u.User != nil {
		username = u.User.Username()
		password, _ = u.User.Password()
	}
	if strings.TrimSpace(database) == "" || strings.TrimSpace(username) == "" {
		return fmt.Errorf("invalid DATABASE_URL")
	}
	sslMode := strings.TrimSpace(u.Query().Get("sslmode"))
	if sslMode == "" {
		sslMode = "disable"
	}
	cfg.App.Datasource.Host = u.Hostname()
	cfg.App.Datasource.Port = port
	cfg.App.Datasource.Database = database
	cfg.App.Datasource.Username = username
	cfg.App.Datasource.Password = password
	cfg.App.Datasource.SSLMode = strings.ToLower(sslMode)
	return nil
}

func applyPositiveIntEnv(name string, target *int) error {
	v := strings.TrimSpace(os.Getenv(name))
	if v == "" {
		return nil
	}
	n, err := strconv.Atoi(v)
	if err != nil || n <= 0 {
		return fmt.Errorf("invalid %s", name)
	}
	*target = n
	return nil
}

func splitCSV(value string) []string {
	parts := strings.Split(value, ",")
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		part = strings.TrimSpace(part)
		if part != "" {
			out = append(out, part)
		}
	}
	return out
}

func validateConfig(cfg Config) error {
	if cfg.App.Port < 1 || cfg.App.Port > 65535 || cfg.App.Datasource.Port < 1 || cfg.App.Datasource.Port > 65535 ||
		strings.TrimSpace(cfg.App.Datasource.Host) == "" || strings.TrimSpace(cfg.App.Datasource.Database) == "" ||
		strings.TrimSpace(cfg.App.Datasource.Username) == "" || strings.TrimSpace(cfg.App.Auth.JWTSecret) == "" {
		return fmt.Errorf("incomplete vade configuration")
	}
	if cfg.App.Auth.AccessTokenTTLMinutes <= 0 || cfg.App.Auth.RefreshTokenTTLMinutes <= 0 || cfg.App.HTTP.AuthRateLimitPerMinute <= 0 {
		return fmt.Errorf("invalid vade TTL/rate-limit configuration")
	}
	if cfg.App.Enrichment.TimeoutMS < 100 || cfg.App.Enrichment.TimeoutMS > 30000 || cfg.App.Enrichment.CacheTTLMinutes < 1 || cfg.App.Enrichment.CacheTTLMinutes > 10080 || cfg.App.Enrichment.MaxRequestsPerMinute < 1 || cfg.App.Enrichment.MaxRequestsPerMinute > 10000 {
		return fmt.Errorf("invalid enrichment configuration")
	}
	for _, endpoint := range []string{cfg.App.Enrichment.DictionaryBaseURL, cfg.App.Enrichment.TranslationBaseURL} {
		u, err := url.Parse(endpoint)
		if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") {
			return fmt.Errorf("invalid enrichment endpoint %q", endpoint)
		}
		if cfg.App.Environment == "production" && u.Scheme != "https" {
			return fmt.Errorf("production enrichment endpoint must use HTTPS: %q", endpoint)
		}
	}
	switch cfg.App.Environment {
	case "local", "test", "development", "production":
	default:
		return fmt.Errorf("invalid environment %q", cfg.App.Environment)
	}
	if len(cfg.App.HTTP.AllowedOrigins) == 0 {
		return fmt.Errorf("at least one CORS origin is required")
	}
	for _, origin := range cfg.App.HTTP.AllowedOrigins {
		if origin == "*" {
			if cfg.App.Environment == "production" {
				return fmt.Errorf("wildcard CORS origin is forbidden in production")
			}
			continue
		}
		if err := validateOrigin(origin); err != nil {
			return err
		}
	}
	for _, proxy := range cfg.App.HTTP.TrustedProxies {
		if net.ParseIP(proxy) != nil {
			continue
		}
		if _, _, err := net.ParseCIDR(proxy); err != nil {
			return fmt.Errorf("invalid trusted proxy %q", proxy)
		}
	}
	if cfg.App.Environment == "production" {
		secret := cfg.App.Auth.JWTSecret
		if len(secret) < 32 || strings.Contains(strings.ToLower(secret), "local-development-secret") || strings.Contains(strings.ToLower(secret), "change-me") {
			return fmt.Errorf("production JWT secret must be at least 32 characters and not use the local default")
		}
		if len(cfg.App.Observability.OpsToken) < 24 {
			return fmt.Errorf("production ops token must be at least 24 characters")
		}
		password := strings.TrimSpace(cfg.App.Datasource.Password)
		if password == "" || password == "12345678" {
			return fmt.Errorf("production database password must be provided outside local defaults")
		}
		sslMode := strings.ToLower(strings.TrimSpace(cfg.App.Datasource.SSLMode))
		if sslMode == "" || sslMode == "disable" {
			return fmt.Errorf("production database SSL mode must not be disabled")
		}
	}
	return nil
}

func validateOrigin(origin string) error {
	u, err := url.Parse(origin)
	if err != nil || u.Scheme == "" || u.Host == "" || u.RawQuery != "" || u.Fragment != "" || (u.Path != "" && u.Path != "/") {
		return fmt.Errorf("invalid CORS origin %q", origin)
	}
	switch u.Scheme {
	case "http", "https", "chrome-extension":
		return nil
	default:
		return fmt.Errorf("unsupported CORS origin scheme %q", u.Scheme)
	}
}

func (c Config) dsn() string {
	d := c.App.Datasource
	u := &url.URL{Scheme: "postgres", Host: net.JoinHostPort(d.Host, strconv.Itoa(d.Port)), Path: "/" + d.Database}
	if d.Password == "" {
		u.User = url.User(d.Username)
	} else {
		u.User = url.UserPassword(d.Username, d.Password)
	}
	query := u.Query()
	query.Set("sslmode", d.SSLMode)
	u.RawQuery = query.Encode()
	return u.String()
}
