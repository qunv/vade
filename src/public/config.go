package main

import (
	"fmt"
	"net"
	"net/url"
	"os"
	"path/filepath"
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
	for _, name := range []string{"default.yaml", "local.yaml"} {
		path := filepath.Join("config", name)
		data, err := os.ReadFile(path)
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
}

func applyEnv(cfg *Config) error {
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
