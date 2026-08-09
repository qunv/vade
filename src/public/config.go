package main

import (
	"fmt"
	"net"
	"net/url"
	"os"
	"path/filepath"
	"strconv"

	"gopkg.in/yaml.v3"
)

type Config struct {
	App struct {
		Name       string `yaml:"name"`
		Port       int    `yaml:"port"`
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
	applyEnv(&cfg)
	if cfg.App.Port == 0 || cfg.App.Datasource.Port == 0 || cfg.App.Datasource.Database == "" || cfg.App.Datasource.Username == "" || cfg.App.Auth.JWTSecret == "" {
		return cfg, fmt.Errorf("incomplete vade configuration")
	}
	return cfg, nil
}

func applyEnv(cfg *Config) {
	if v := os.Getenv("VADE_PORT"); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			cfg.App.Port = n
		}
	}
	if v := os.Getenv("VADE_DB_HOST"); v != "" {
		cfg.App.Datasource.Host = v
	}
	if v := os.Getenv("VADE_DB_PORT"); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			cfg.App.Datasource.Port = n
		}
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
	if v := os.Getenv("VADE_JWT_SECRET"); v != "" {
		cfg.App.Auth.JWTSecret = v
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
