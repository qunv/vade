package config

import (
	"fmt"
	"net"
	"net/url"
	"os"
	"strconv"
	"strings"

	"gopkg.in/yaml.v3"
)

type ReadingSourceConfig struct {
	ID                  string   `yaml:"id"`
	Type                string   `yaml:"type"`
	Enabled             bool     `yaml:"enabled"`
	Publisher           string   `yaml:"publisher"`
	FeedURL             string   `yaml:"feedUrl"`
	AllowedArticleHosts []string `yaml:"allowedArticleHosts"`
	Language            string   `yaml:"language"`
	RightsStatus        string   `yaml:"rightsStatus"`
	RightsReference     string   `yaml:"rightsReference"`
	Capabilities        []string `yaml:"capabilities"`
	TimeoutMS           int      `yaml:"timeoutMs"`
	CacheTTLMinutes     int      `yaml:"cacheTtlMinutes"`
	MaxItems            int      `yaml:"maxItems"`
}

const (
	readingRightsPublicDomain      = "public-domain"
	readingRightsLicensed          = "licensed"
	readingRightsPermissionGranted = "permission-granted"
	readingRightsRestricted        = "restricted"
	readingRightsUnverified        = "unverified"

	readingCapabilityDisplayExcerpt   = "display-excerpt"
	readingCapabilityLocalLearning    = "local-learning-analysis"
	readingCapabilityExternalSemantic = "external-semantic-analysis"
)

type ReadingSemanticConfig struct {
	Enabled                  bool    `yaml:"enabled"`
	Mode                     string  `yaml:"mode"`
	Provider                 string  `yaml:"provider"`
	Endpoint                 string  `yaml:"endpoint"`
	Model                    string  `yaml:"model"`
	ModelVersion             string  `yaml:"modelVersion"`
	Dimensions               int     `yaml:"dimensions"`
	TimeoutMS                int     `yaml:"timeoutMs"`
	EventWindowMinutes       int     `yaml:"eventWindowMinutes"`
	StructuralWindowMinutes  int     `yaml:"structuralWindowMinutes"`
	SimilarityThreshold      float64 `yaml:"similarityThreshold"`
	TopicSimilarityThreshold float64 `yaml:"topicSimilarityThreshold"`
	EmbeddingCacheEntries    int     `yaml:"embeddingCacheEntries"`
	MaxBatchSize             int     `yaml:"maxBatchSize"`
	OpenAIAPIKey             string  `yaml:"-"`
}

type ReadingTopicRankingConfig struct {
	EventWeight      int `yaml:"eventWeight"`
	SourceWeight     int `yaml:"sourceWeight"`
	FreshnessWeight  int `yaml:"freshnessWeight"`
	NewsWeight       int `yaml:"newsWeight"`
	EnglishWeight    int `yaml:"englishWeight"`
	ExpressionWeight int `yaml:"expressionWeight"`
}

type ReadingExpressionConfig struct {
	Enabled               bool   `yaml:"enabled"`
	Mode                  string `yaml:"mode"`
	MaxCandidates         int    `yaml:"maxCandidates"`
	MaxArticleCandidates  int    `yaml:"maxArticleCandidates"`
	MaxArticleSuggestions int    `yaml:"maxArticleSuggestions"`
	MaxTopicSuggestions   int    `yaml:"maxTopicSuggestions"`
}

type ReadingMemoryConfig struct {
	Enabled             bool    `yaml:"enabled"`
	SimilarityThreshold float64 `yaml:"similarityThreshold"`
	WindowDays          int     `yaml:"windowDays"`
	RetentionDays       int     `yaml:"retentionDays"`
	MaxIdentities       int     `yaml:"maxIdentities"`
	TimeoutMS           int     `yaml:"timeoutMs"`
}

// WebConfig controls the React web app served by the API process (see
// docs/product-design/WEB_APP_PLAN.md). It is disabled unless explicitly enabled.
type WebConfig struct {
	Enabled bool `yaml:"enabled"`
	// PublicURL is the origin users load the web app from; handoff and SSO
	// redirects return here. It must be a bare origin (scheme, host, optional port).
	PublicURL string `yaml:"publicUrl"`
	// Origins are the browser origins allowed to call the cookie-based
	// /v1/auth/web endpoints. Empty means [PublicURL]. Local development adds
	// the Vite dev server, which proxies /v1 and keeps its own Origin header.
	Origins []string `yaml:"origins"`
	// Dir serves the web build from disk (development). Empty uses the build
	// embedded in the binary.
	Dir string `yaml:"dir"`
}

// EffectiveOrigins returns the origins allowed to use cookie-based web auth.
func (w WebConfig) EffectiveOrigins() []string {
	if !w.Enabled {
		return nil
	}
	if len(w.Origins) > 0 {
		return w.Origins
	}
	return []string{strings.TrimRight(strings.TrimSpace(w.PublicURL), "/")}
}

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
		Web        WebConfig `yaml:"web"`
		Enrichment struct {
			DictionaryBaseURL     string `yaml:"dictionaryBaseUrl"`
			TranslationBaseURL    string `yaml:"translationBaseUrl"`
			TimeoutMS             int    `yaml:"timeoutMs"`
			CacheTTLMinutes       int    `yaml:"cacheTtlMinutes"`
			MaxRequestsPerMinute  int    `yaml:"maxRequestsPerMinute"`
			MaxConcurrentRequests int    `yaml:"maxConcurrentRequests"`
			Workers               int    `yaml:"workers"`
		} `yaml:"enrichment"`
		Reading struct {
			Enabled         bool                      `yaml:"enabled"`
			CNBCFeedURL     string                    `yaml:"cnbcFeedUrl"`
			TimeoutMS       int                       `yaml:"timeoutMs"`
			CacheTTLMinutes int                       `yaml:"cacheTtlMinutes"`
			MaxArticles     int                       `yaml:"maxArticles"`
			Sources         []ReadingSourceConfig     `yaml:"sources"`
			Semantic        ReadingSemanticConfig     `yaml:"semantic"`
			TopicRanking    ReadingTopicRankingConfig `yaml:"topicRanking"`
			Expressions     ReadingExpressionConfig   `yaml:"expressions"`
			Memory          ReadingMemoryConfig       `yaml:"memory"`
		} `yaml:"reading"`
		Datasource struct {
			Host                   string `yaml:"host"`
			Port                   int    `yaml:"port"`
			Database               string `yaml:"database"`
			Username               string `yaml:"username"`
			Password               string `yaml:"password"`
			SSLMode                string `yaml:"sslmode"`
			MaxOpenConns           int    `yaml:"maxOpenConns"`
			MaxIdleConns           int    `yaml:"maxIdleConns"`
			ConnMaxLifetimeMinutes int    `yaml:"connMaxLifetimeMinutes"`
			ConnMaxIdleTimeMinutes int    `yaml:"connMaxIdleTimeMinutes"`
		} `yaml:"datasource"`
		Auth struct {
			JWTSecret              string `yaml:"jwtSecret"`
			AccessTokenTTLMinutes  int    `yaml:"accessTokenTtlMinutes"`
			RefreshTokenTTLMinutes int    `yaml:"refreshTokenTtlMinutes"`
			SSO                    struct {
				AttemptTTLMinutes   int      `yaml:"attemptTtlMinutes"`
				ExchangeTTLMinutes  int      `yaml:"exchangeTtlMinutes"`
				AllowedExtensionIDs []string `yaml:"allowedExtensionIds"`
				Google              struct {
					ClientID         string `yaml:"clientId"`
					ClientSecret     string `yaml:"clientSecret"`
					CallbackURL      string `yaml:"callbackUrl"`
					AuthorizationURL string `yaml:"authorizationUrl"`
					TokenURL         string `yaml:"tokenUrl"`
					JWKSURL          string `yaml:"jwksUrl"`
				} `yaml:"google"`
				Apple struct {
					ClientID         string `yaml:"clientId"`
					TeamID           string `yaml:"teamId"`
					KeyID            string `yaml:"keyId"`
					PrivateKey       string `yaml:"privateKey"`
					CallbackURL      string `yaml:"callbackUrl"`
					AuthorizationURL string `yaml:"authorizationUrl"`
					TokenURL         string `yaml:"tokenUrl"`
					JWKSURL          string `yaml:"jwksUrl"`
				} `yaml:"apple"`
			} `yaml:"sso"`
		} `yaml:"auth"`
	} `yaml:"app"`
}

func Load() (Config, error) {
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
	ApplyDefaults(&cfg)
	if err := applyEnv(&cfg); err != nil {
		return cfg, err
	}
	if err := validateConfig(cfg); err != nil {
		return cfg, err
	}
	return cfg, nil
}

func ApplyDefaults(cfg *Config) {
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
	if cfg.App.Datasource.MaxOpenConns == 0 {
		cfg.App.Datasource.MaxOpenConns = 20
	}
	if cfg.App.Datasource.MaxIdleConns == 0 {
		cfg.App.Datasource.MaxIdleConns = 10
	}
	if cfg.App.Datasource.ConnMaxLifetimeMinutes == 0 {
		cfg.App.Datasource.ConnMaxLifetimeMinutes = 30
	}
	if cfg.App.Datasource.ConnMaxIdleTimeMinutes == 0 {
		cfg.App.Datasource.ConnMaxIdleTimeMinutes = 5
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
	if cfg.App.Enrichment.MaxConcurrentRequests == 0 {
		cfg.App.Enrichment.MaxConcurrentRequests = 8
	}
	if cfg.App.Enrichment.Workers == 0 {
		cfg.App.Enrichment.Workers = 2
	}
	if strings.TrimSpace(cfg.App.Reading.CNBCFeedURL) == "" {
		cfg.App.Reading.CNBCFeedURL = "https://www.cnbc.com/id/100003114/device/rss/rss.html"
	}
	if cfg.App.Reading.TimeoutMS == 0 {
		cfg.App.Reading.TimeoutMS = 6000
	}
	if cfg.App.Reading.CacheTTLMinutes == 0 {
		cfg.App.Reading.CacheTTLMinutes = 15
	}
	if cfg.App.Reading.MaxArticles == 0 {
		cfg.App.Reading.MaxArticles = 24
	}
	semantic := &cfg.App.Reading.Semantic
	semantic.Mode = strings.ToLower(strings.TrimSpace(semantic.Mode))
	if semantic.Mode == "" {
		semantic.Mode = "shadow"
	}
	semantic.Provider = strings.ToLower(strings.TrimSpace(semantic.Provider))
	if semantic.Provider == "" {
		semantic.Provider = "openai"
	}
	semantic.Endpoint = strings.TrimSpace(semantic.Endpoint)
	if semantic.Endpoint == "" {
		semantic.Endpoint = "https://api.openai.com/v1/embeddings"
	}
	semantic.Model = strings.TrimSpace(semantic.Model)
	if semantic.Model == "" {
		semantic.Model = "text-embedding-3-small"
	}
	semantic.ModelVersion = strings.TrimSpace(semantic.ModelVersion)
	if semantic.TimeoutMS == 0 {
		semantic.TimeoutMS = 8000
	}
	if semantic.EventWindowMinutes == 0 {
		semantic.EventWindowMinutes = 720
	}
	if semantic.StructuralWindowMinutes == 0 {
		semantic.StructuralWindowMinutes = 720
	}
	if semantic.EmbeddingCacheEntries == 0 {
		semantic.EmbeddingCacheEntries = 256
	}
	if semantic.MaxBatchSize == 0 {
		semantic.MaxBatchSize = 32
	}
	topicRanking := &cfg.App.Reading.TopicRanking
	if topicRanking.EventWeight == 0 {
		topicRanking.EventWeight = 20
	}
	if topicRanking.SourceWeight == 0 {
		topicRanking.SourceWeight = 12
	}
	if topicRanking.FreshnessWeight == 0 {
		topicRanking.FreshnessWeight = 4
	}
	if topicRanking.NewsWeight == 0 {
		topicRanking.NewsWeight = 4
	}
	if topicRanking.EnglishWeight == 0 {
		topicRanking.EnglishWeight = 4
	}
	if topicRanking.ExpressionWeight == 0 {
		topicRanking.ExpressionWeight = 2
	}
	expressions := &cfg.App.Reading.Expressions
	expressions.Mode = strings.ToLower(strings.TrimSpace(expressions.Mode))
	if expressions.Mode == "" {
		expressions.Mode = "shadow"
	}
	if expressions.MaxCandidates == 0 {
		expressions.MaxCandidates = 192
	}
	if expressions.MaxArticleCandidates == 0 {
		expressions.MaxArticleCandidates = 40
	}
	if expressions.MaxArticleSuggestions == 0 {
		expressions.MaxArticleSuggestions = 8
	}
	if expressions.MaxTopicSuggestions == 0 {
		expressions.MaxTopicSuggestions = 12
	}
	memory := &cfg.App.Reading.Memory
	if memory.WindowDays == 0 {
		memory.WindowDays = 7
	}
	if memory.RetentionDays == 0 {
		memory.RetentionDays = 35
	}
	if memory.MaxIdentities == 0 {
		memory.MaxIdentities = 256
	}
	if memory.TimeoutMS == 0 {
		memory.TimeoutMS = 2000
	}
	for i := range cfg.App.Reading.Sources {
		source := &cfg.App.Reading.Sources[i]
		source.ID = strings.ToLower(strings.TrimSpace(source.ID))
		source.Type = strings.ToLower(strings.TrimSpace(source.Type))
		if source.Type == "" {
			source.Type = "rss"
		}
		source.Publisher = strings.TrimSpace(source.Publisher)
		source.FeedURL = strings.TrimSpace(source.FeedURL)
		source.Language = strings.ToLower(strings.TrimSpace(source.Language))
		source.RightsStatus = strings.ToLower(strings.TrimSpace(source.RightsStatus))
		source.RightsReference = strings.TrimSpace(source.RightsReference)
		source.Capabilities = normalizedReadingCapabilities(source.Capabilities)
		if len(source.Capabilities) == 0 {
			source.Capabilities = defaultReadingCapabilities(source.RightsStatus)
		}
		if source.Language == "" {
			source.Language = "en"
		}
		if source.TimeoutMS == 0 {
			source.TimeoutMS = cfg.App.Reading.TimeoutMS
		}
		if source.CacheTTLMinutes == 0 {
			source.CacheTTLMinutes = cfg.App.Reading.CacheTTLMinutes
		}
		if source.MaxItems == 0 {
			source.MaxItems = cfg.App.Reading.MaxArticles
		}
		if source.Type == "cnbc" {
			if source.Publisher == "" {
				source.Publisher = "CNBC"
			}
			if source.FeedURL == "" {
				source.FeedURL = cfg.App.Reading.CNBCFeedURL
			}
			if len(source.AllowedArticleHosts) == 0 {
				source.AllowedArticleHosts = []string{"cnbc.com"}
			}
		}
	}
	if cfg.App.Auth.SSO.AttemptTTLMinutes == 0 {
		cfg.App.Auth.SSO.AttemptTTLMinutes = 10
	}
	if cfg.App.Auth.SSO.ExchangeTTLMinutes == 0 {
		cfg.App.Auth.SSO.ExchangeTTLMinutes = 2
	}
	google := &cfg.App.Auth.SSO.Google
	if strings.TrimSpace(google.AuthorizationURL) == "" {
		google.AuthorizationURL = "https://accounts.google.com/o/oauth2/v2/auth"
	}
	if strings.TrimSpace(google.TokenURL) == "" {
		google.TokenURL = "https://oauth2.googleapis.com/token"
	}
	if strings.TrimSpace(google.JWKSURL) == "" {
		google.JWKSURL = "https://www.googleapis.com/oauth2/v3/certs"
	}
	apple := &cfg.App.Auth.SSO.Apple
	if strings.TrimSpace(apple.AuthorizationURL) == "" {
		apple.AuthorizationURL = "https://appleid.apple.com/auth/authorize"
	}
	if strings.TrimSpace(apple.TokenURL) == "" {
		apple.TokenURL = "https://appleid.apple.com/auth/token"
	}
	if strings.TrimSpace(apple.JWKSURL) == "" {
		apple.JWKSURL = "https://appleid.apple.com/auth/keys"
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
	if err := applyPositiveIntEnv("VADE_DB_MAX_OPEN_CONNS", &cfg.App.Datasource.MaxOpenConns); err != nil {
		return err
	}
	if err := applyPositiveIntEnv("VADE_DB_MAX_IDLE_CONNS", &cfg.App.Datasource.MaxIdleConns); err != nil {
		return err
	}
	if err := applyPositiveIntEnv("VADE_DB_CONN_MAX_LIFETIME_MINUTES", &cfg.App.Datasource.ConnMaxLifetimeMinutes); err != nil {
		return err
	}
	if err := applyPositiveIntEnv("VADE_DB_CONN_MAX_IDLE_TIME_MINUTES", &cfg.App.Datasource.ConnMaxIdleTimeMinutes); err != nil {
		return err
	}
	if v := os.Getenv("VADE_JWT_SECRET"); v != "" {
		cfg.App.Auth.JWTSecret = v
	}
	if err := applyPositiveIntEnv("VADE_SSO_ATTEMPT_TTL_MINUTES", &cfg.App.Auth.SSO.AttemptTTLMinutes); err != nil {
		return err
	}
	if err := applyPositiveIntEnv("VADE_SSO_EXCHANGE_TTL_MINUTES", &cfg.App.Auth.SSO.ExchangeTTLMinutes); err != nil {
		return err
	}
	if v := strings.TrimSpace(os.Getenv("VADE_SSO_EXTENSION_IDS")); v != "" {
		cfg.App.Auth.SSO.AllowedExtensionIDs = splitCSV(v)
	}
	if v := strings.TrimSpace(os.Getenv("VADE_GOOGLE_CLIENT_ID")); v != "" {
		cfg.App.Auth.SSO.Google.ClientID = v
	}
	if v := os.Getenv("VADE_GOOGLE_CLIENT_SECRET"); v != "" {
		cfg.App.Auth.SSO.Google.ClientSecret = v
	}
	if v := strings.TrimSpace(os.Getenv("VADE_GOOGLE_CALLBACK_URL")); v != "" {
		cfg.App.Auth.SSO.Google.CallbackURL = v
	}
	if v := strings.TrimSpace(os.Getenv("VADE_GOOGLE_AUTHORIZATION_URL")); v != "" {
		cfg.App.Auth.SSO.Google.AuthorizationURL = v
	}
	if v := strings.TrimSpace(os.Getenv("VADE_GOOGLE_TOKEN_URL")); v != "" {
		cfg.App.Auth.SSO.Google.TokenURL = v
	}
	if v := strings.TrimSpace(os.Getenv("VADE_GOOGLE_JWKS_URL")); v != "" {
		cfg.App.Auth.SSO.Google.JWKSURL = v
	}
	if v := strings.TrimSpace(os.Getenv("VADE_APPLE_CLIENT_ID")); v != "" {
		cfg.App.Auth.SSO.Apple.ClientID = v
	}
	if v := strings.TrimSpace(os.Getenv("VADE_APPLE_TEAM_ID")); v != "" {
		cfg.App.Auth.SSO.Apple.TeamID = v
	}
	if v := strings.TrimSpace(os.Getenv("VADE_APPLE_KEY_ID")); v != "" {
		cfg.App.Auth.SSO.Apple.KeyID = v
	}
	if v := os.Getenv("VADE_APPLE_PRIVATE_KEY"); v != "" {
		cfg.App.Auth.SSO.Apple.PrivateKey = v
	}
	if v := strings.TrimSpace(os.Getenv("VADE_APPLE_CALLBACK_URL")); v != "" {
		cfg.App.Auth.SSO.Apple.CallbackURL = v
	}
	if v := strings.TrimSpace(os.Getenv("VADE_APPLE_AUTHORIZATION_URL")); v != "" {
		cfg.App.Auth.SSO.Apple.AuthorizationURL = v
	}
	if v := strings.TrimSpace(os.Getenv("VADE_APPLE_TOKEN_URL")); v != "" {
		cfg.App.Auth.SSO.Apple.TokenURL = v
	}
	if v := strings.TrimSpace(os.Getenv("VADE_APPLE_JWKS_URL")); v != "" {
		cfg.App.Auth.SSO.Apple.JWKSURL = v
	}
	if v := os.Getenv("VADE_OPS_TOKEN"); v != "" {
		cfg.App.Observability.OpsToken = strings.TrimSpace(v)
	}
	if v := strings.TrimSpace(os.Getenv("VADE_WEB_ENABLED")); v != "" {
		enabled, err := strconv.ParseBool(v)
		if err != nil {
			return fmt.Errorf("invalid VADE_WEB_ENABLED: %w", err)
		}
		cfg.App.Web.Enabled = enabled
	}
	if v := strings.TrimSpace(os.Getenv("VADE_WEB_PUBLIC_URL")); v != "" {
		cfg.App.Web.PublicURL = v
	}
	if v := strings.TrimSpace(os.Getenv("VADE_WEB_ORIGINS")); v != "" {
		cfg.App.Web.Origins = splitCSV(v)
	}
	if v, ok := os.LookupEnv("VADE_WEB_DIR"); ok {
		cfg.App.Web.Dir = strings.TrimSpace(v)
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
	if err := applyPositiveIntEnv("VADE_ENRICH_MAX_CONCURRENT_REQUESTS", &cfg.App.Enrichment.MaxConcurrentRequests); err != nil {
		return err
	}
	if err := applyPositiveIntEnv("VADE_ENRICH_WORKERS", &cfg.App.Enrichment.Workers); err != nil {
		return err
	}
	if v := strings.TrimSpace(os.Getenv("VADE_READING_ENABLED")); v != "" {
		enabled, err := strconv.ParseBool(v)
		if err != nil {
			return fmt.Errorf("invalid VADE_READING_ENABLED: %w", err)
		}
		cfg.App.Reading.Enabled = enabled
	}
	if v := strings.TrimSpace(os.Getenv("VADE_READING_CNBC_FEED_URL")); v != "" {
		cfg.App.Reading.CNBCFeedURL = v
		for i := range cfg.App.Reading.Sources {
			if cfg.App.Reading.Sources[i].Type == "cnbc" || cfg.App.Reading.Sources[i].ID == "cnbc" {
				cfg.App.Reading.Sources[i].FeedURL = v
			}
		}
	}
	if err := applyPositiveIntEnv("VADE_READING_TIMEOUT_MS", &cfg.App.Reading.TimeoutMS); err != nil {
		return err
	}
	if err := applyPositiveIntEnv("VADE_READING_CACHE_TTL_MINUTES", &cfg.App.Reading.CacheTTLMinutes); err != nil {
		return err
	}
	if err := applyPositiveIntEnv("VADE_READING_MAX_ARTICLES", &cfg.App.Reading.MaxArticles); err != nil {
		return err
	}
	semantic := &cfg.App.Reading.Semantic
	if v := strings.TrimSpace(os.Getenv("VADE_READING_SEMANTIC_ENABLED")); v != "" {
		enabled, err := strconv.ParseBool(v)
		if err != nil {
			return fmt.Errorf("invalid VADE_READING_SEMANTIC_ENABLED: %w", err)
		}
		semantic.Enabled = enabled
	}
	for envName, target := range map[string]*string{
		"VADE_READING_SEMANTIC_MODE":          &semantic.Mode,
		"VADE_READING_SEMANTIC_PROVIDER":      &semantic.Provider,
		"VADE_READING_SEMANTIC_ENDPOINT":      &semantic.Endpoint,
		"VADE_READING_SEMANTIC_MODEL":         &semantic.Model,
		"VADE_READING_SEMANTIC_MODEL_VERSION": &semantic.ModelVersion,
	} {
		if v := strings.TrimSpace(os.Getenv(envName)); v != "" {
			*target = v
		}
	}
	if v := strings.TrimSpace(os.Getenv("VADE_READING_SEMANTIC_OPENAI_API_KEY")); v != "" {
		semantic.OpenAIAPIKey = v
	}
	for envName, target := range map[string]*int{
		"VADE_READING_SEMANTIC_TIMEOUT_MS":                &semantic.TimeoutMS,
		"VADE_READING_SEMANTIC_EVENT_WINDOW_MINUTES":      &semantic.EventWindowMinutes,
		"VADE_READING_SEMANTIC_STRUCTURAL_WINDOW_MINUTES": &semantic.StructuralWindowMinutes,
		"VADE_READING_SEMANTIC_CACHE_ENTRIES":             &semantic.EmbeddingCacheEntries,
		"VADE_READING_SEMANTIC_MAX_BATCH_SIZE":            &semantic.MaxBatchSize,
		"VADE_READING_SEMANTIC_DIMENSIONS":                &semantic.Dimensions,
	} {
		if err := applyPositiveIntEnv(envName, target); err != nil {
			return err
		}
	}
	if v := strings.TrimSpace(os.Getenv("VADE_READING_SEMANTIC_SIMILARITY_THRESHOLD")); v != "" {
		threshold, err := strconv.ParseFloat(v, 64)
		if err != nil {
			return fmt.Errorf("invalid VADE_READING_SEMANTIC_SIMILARITY_THRESHOLD: %w", err)
		}
		semantic.SimilarityThreshold = threshold
	}
	if v := strings.TrimSpace(os.Getenv("VADE_READING_TOPIC_SIMILARITY_THRESHOLD")); v != "" {
		threshold, err := strconv.ParseFloat(v, 64)
		if err != nil {
			return fmt.Errorf("invalid VADE_READING_TOPIC_SIMILARITY_THRESHOLD: %w", err)
		}
		semantic.TopicSimilarityThreshold = threshold
	}
	expressions := &cfg.App.Reading.Expressions
	if v := strings.TrimSpace(os.Getenv("VADE_READING_EXPRESSIONS_ENABLED")); v != "" {
		enabled, err := strconv.ParseBool(v)
		if err != nil {
			return fmt.Errorf("invalid VADE_READING_EXPRESSIONS_ENABLED: %w", err)
		}
		expressions.Enabled = enabled
	}
	if v := strings.TrimSpace(os.Getenv("VADE_READING_EXPRESSIONS_MODE")); v != "" {
		expressions.Mode = strings.ToLower(v)
	}
	for envName, target := range map[string]*int{
		"VADE_READING_EXPRESSIONS_MAX_CANDIDATES":          &expressions.MaxCandidates,
		"VADE_READING_EXPRESSIONS_MAX_ARTICLE_CANDIDATES":  &expressions.MaxArticleCandidates,
		"VADE_READING_EXPRESSIONS_MAX_ARTICLE_SUGGESTIONS": &expressions.MaxArticleSuggestions,
		"VADE_READING_EXPRESSIONS_MAX_TOPIC_SUGGESTIONS":   &expressions.MaxTopicSuggestions,
	} {
		if err := applyPositiveIntEnv(envName, target); err != nil {
			return err
		}
	}
	memory := &cfg.App.Reading.Memory
	if v := strings.TrimSpace(os.Getenv("VADE_READING_MEMORY_ENABLED")); v != "" {
		enabled, err := strconv.ParseBool(v)
		if err != nil {
			return fmt.Errorf("invalid VADE_READING_MEMORY_ENABLED: %w", err)
		}
		memory.Enabled = enabled
	}
	if v := strings.TrimSpace(os.Getenv("VADE_READING_MEMORY_SIMILARITY_THRESHOLD")); v != "" {
		threshold, err := strconv.ParseFloat(v, 64)
		if err != nil {
			return fmt.Errorf("invalid VADE_READING_MEMORY_SIMILARITY_THRESHOLD: %w", err)
		}
		memory.SimilarityThreshold = threshold
	}
	for envName, target := range map[string]*int{
		"VADE_READING_MEMORY_WINDOW_DAYS":    &memory.WindowDays,
		"VADE_READING_MEMORY_RETENTION_DAYS": &memory.RetentionDays,
		"VADE_READING_MEMORY_MAX_IDENTITIES": &memory.MaxIdentities,
		"VADE_READING_MEMORY_TIMEOUT_MS":     &memory.TimeoutMS,
	} {
		if err := applyPositiveIntEnv(envName, target); err != nil {
			return err
		}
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
	if cfg.App.Datasource.MaxOpenConns < 1 || cfg.App.Datasource.MaxOpenConns > 1000 ||
		cfg.App.Datasource.MaxIdleConns < 1 || cfg.App.Datasource.MaxIdleConns > cfg.App.Datasource.MaxOpenConns ||
		cfg.App.Datasource.ConnMaxLifetimeMinutes < 1 || cfg.App.Datasource.ConnMaxLifetimeMinutes > 1440 ||
		cfg.App.Datasource.ConnMaxIdleTimeMinutes < 1 || cfg.App.Datasource.ConnMaxIdleTimeMinutes > 1440 {
		return fmt.Errorf("invalid database pool configuration")
	}
	if cfg.App.Auth.SSO.AttemptTTLMinutes < 1 || cfg.App.Auth.SSO.AttemptTTLMinutes > 60 || cfg.App.Auth.SSO.ExchangeTTLMinutes < 1 || cfg.App.Auth.SSO.ExchangeTTLMinutes > 10 {
		return fmt.Errorf("invalid SSO TTL configuration")
	}
	if err := validateSSOConfig(cfg); err != nil {
		return err
	}
	if cfg.App.Enrichment.TimeoutMS < 100 || cfg.App.Enrichment.TimeoutMS > 30000 || cfg.App.Enrichment.CacheTTLMinutes < 1 || cfg.App.Enrichment.CacheTTLMinutes > 10080 || cfg.App.Enrichment.MaxRequestsPerMinute < 1 || cfg.App.Enrichment.MaxRequestsPerMinute > 10000 || cfg.App.Enrichment.MaxConcurrentRequests < 1 || cfg.App.Enrichment.MaxConcurrentRequests > 128 || cfg.App.Enrichment.Workers < 1 || cfg.App.Enrichment.Workers > 32 {
		return fmt.Errorf("invalid enrichment configuration")
	}
	if cfg.App.Reading.Enabled {
		if cfg.App.Reading.TimeoutMS < 100 || cfg.App.Reading.TimeoutMS > 30000 || cfg.App.Reading.CacheTTLMinutes < 1 || cfg.App.Reading.CacheTTLMinutes > 1440 || cfg.App.Reading.MaxArticles < 1 || cfg.App.Reading.MaxArticles > 60 {
			return fmt.Errorf("invalid reading configuration")
		}
		sources := cfg.EffectiveReadingSources()
		enabledCount := 0
		seenSourceIDs := make(map[string]struct{}, len(sources))
		for _, source := range sources {
			if !validReadingSourceID(source.ID) {
				return fmt.Errorf("invalid reading source id %q", source.ID)
			}
			if _, exists := seenSourceIDs[source.ID]; exists {
				return fmt.Errorf("duplicate reading source id %q", source.ID)
			}
			seenSourceIDs[source.ID] = struct{}{}
			if !validReadingRightsStatus(source.RightsStatus) {
				return fmt.Errorf("invalid reading rights status %q for source %q", source.RightsStatus, source.ID)
			}
			if source.RightsReference != "" {
				rightsURL, err := url.Parse(source.RightsReference)
				if err != nil || rightsURL.Scheme != "https" || rightsURL.Host == "" || rightsURL.User != nil {
					return fmt.Errorf("invalid reading rights reference %q for source %q", source.RightsReference, source.ID)
				}
			}
			capabilities, err := validateReadingCapabilities(source)
			if err != nil {
				return err
			}
			if !source.Enabled {
				continue
			}
			enabledCount++
			if enabledCount > 8 {
				return fmt.Errorf("reading supports at most 8 enabled sources")
			}
			if source.RightsReference == "" {
				return fmt.Errorf("reading source %q cannot be enabled without an HTTPS rights reference", source.ID)
			}
			if capabilities[readingCapabilityLocalLearning] && !capabilities[readingCapabilityDisplayExcerpt] {
				return fmt.Errorf("reading source %q local learning analysis requires excerpt display", source.ID)
			}
			if capabilities[readingCapabilityExternalSemantic] && !readingRightsAllowUse(source.RightsStatus) {
				return fmt.Errorf("reading source %q cannot enable external semantic analysis without approved content-use rights", source.ID)
			}
			if capabilities[readingCapabilityExternalSemantic] && !capabilities[readingCapabilityLocalLearning] {
				return fmt.Errorf("reading source %q external semantic analysis requires local learning analysis", source.ID)
			}
			if source.Type != "rss" && source.Type != "cnbc" {
				return fmt.Errorf("unsupported reading source type %q", source.Type)
			}
			if strings.TrimSpace(source.Publisher) == "" || len(source.Publisher) > 120 || len(source.Language) < 2 || len(source.Language) > 16 {
				return fmt.Errorf("invalid reading source metadata for %q", source.ID)
			}
			if source.TimeoutMS < 100 || source.TimeoutMS > 30000 || source.CacheTTLMinutes < 1 || source.CacheTTLMinutes > 1440 || source.MaxItems < 1 || source.MaxItems > 100 {
				return fmt.Errorf("invalid reading source limits for %q", source.ID)
			}
			readingURL, err := url.Parse(source.FeedURL)
			if err != nil || readingURL.Host == "" || readingURL.User != nil || (readingURL.Scheme != "http" && readingURL.Scheme != "https") {
				return fmt.Errorf("invalid reading endpoint %q", source.FeedURL)
			}
			if cfg.App.Environment == "production" && readingURL.Scheme != "https" {
				return fmt.Errorf("production reading endpoint must use HTTPS: %q", source.FeedURL)
			}
			if len(source.AllowedArticleHosts) == 0 {
				return fmt.Errorf("reading source %q requires allowed article hosts", source.ID)
			}
			for _, host := range source.AllowedArticleHosts {
				if !validReadingHost(host) {
					return fmt.Errorf("invalid reading article host %q for source %q", host, source.ID)
				}
			}
		}
		if enabledCount == 0 {
			return fmt.Errorf("reading requires at least one enabled source")
		}
		semantic := cfg.App.Reading.Semantic
		memory := cfg.App.Reading.Memory
		if memory.Enabled {
			if !semantic.Enabled || semantic.Mode != "active" {
				return fmt.Errorf("reading topic memory requires semantic mode active")
			}
			if memory.SimilarityThreshold <= 0 || memory.SimilarityThreshold > 1 {
				return fmt.Errorf("reading topic memory similarityThreshold must be calibrated between 0 and 1")
			}
			if memory.WindowDays < 2 || memory.WindowDays > 30 || memory.RetentionDays < memory.WindowDays || memory.RetentionDays > 365 || memory.MaxIdentities < 1 || memory.MaxIdentities > 1024 || memory.TimeoutMS < 100 || memory.TimeoutMS > 10000 {
				return fmt.Errorf("invalid reading topic memory limits")
			}
		}
		expressions := cfg.App.Reading.Expressions
		if expressions.Enabled {
			if expressions.Mode != "shadow" && expressions.Mode != "active" {
				return fmt.Errorf("invalid reading expressions mode %q", expressions.Mode)
			}
			if !semantic.Enabled {
				return fmt.Errorf("reading expressions require semantic embeddings to be enabled")
			}
			if expressions.MaxCandidates < 1 || expressions.MaxCandidates > 512 || expressions.MaxArticleCandidates < 1 || expressions.MaxArticleCandidates > 128 || expressions.MaxArticleSuggestions < 1 || expressions.MaxArticleSuggestions > 24 || expressions.MaxTopicSuggestions < 1 || expressions.MaxTopicSuggestions > 32 {
				return fmt.Errorf("invalid reading expression limits")
			}
			if expressions.MaxArticleSuggestions > expressions.MaxArticleCandidates {
				return fmt.Errorf("reading expression article suggestions cannot exceed article candidates")
			}
		}
		if semantic.Enabled {
			if semantic.Mode != "shadow" && semantic.Mode != "active" {
				return fmt.Errorf("invalid reading semantic mode %q", semantic.Mode)
			}
			if semantic.Provider != "openai" {
				return fmt.Errorf("unsupported reading semantic provider %q", semantic.Provider)
			}
			if strings.TrimSpace(semantic.Model) == "" || len(semantic.Model) > 120 || strings.TrimSpace(semantic.ModelVersion) == "" || len(semantic.ModelVersion) > 160 {
				return fmt.Errorf("reading semantic model and modelVersion are required")
			}
			if semantic.SimilarityThreshold <= 0 || semantic.SimilarityThreshold > 1 {
				return fmt.Errorf("reading semantic similarityThreshold must be calibrated between 0 and 1")
			}
			if semantic.Mode == "active" && (semantic.TopicSimilarityThreshold <= 0 || semantic.TopicSimilarityThreshold > 1) {
				return fmt.Errorf("reading semantic topicSimilarityThreshold must be calibrated between 0 and 1 in active mode")
			}
			if semantic.TimeoutMS < 100 || semantic.TimeoutMS > 30000 || semantic.EventWindowMinutes < 1 || semantic.EventWindowMinutes > 2880 || semantic.StructuralWindowMinutes < 1 || semantic.StructuralWindowMinutes > 2880 || semantic.EmbeddingCacheEntries < 1 || semantic.EmbeddingCacheEntries > 4096 || semantic.MaxBatchSize < 1 || semantic.MaxBatchSize > 60 || semantic.Dimensions < 0 || semantic.Dimensions > 3072 {
				return fmt.Errorf("invalid reading semantic limits")
			}
			semanticURL, err := url.Parse(semantic.Endpoint)
			if err != nil || semanticURL.Host == "" || semanticURL.User != nil || (semanticURL.Scheme != "http" && semanticURL.Scheme != "https") {
				return fmt.Errorf("invalid reading semantic endpoint %q", semantic.Endpoint)
			}
			if cfg.App.Environment == "production" && semanticURL.Scheme != "https" {
				return fmt.Errorf("production reading semantic endpoint must use HTTPS: %q", semantic.Endpoint)
			}
			if semantic.Provider == "openai" && strings.TrimSpace(semantic.OpenAIAPIKey) == "" {
				return fmt.Errorf("reading semantic OpenAI API key is required when enabled")
			}
		}
	}
	for _, weight := range []int{cfg.App.Reading.TopicRanking.EventWeight, cfg.App.Reading.TopicRanking.SourceWeight, cfg.App.Reading.TopicRanking.FreshnessWeight, cfg.App.Reading.TopicRanking.NewsWeight, cfg.App.Reading.TopicRanking.EnglishWeight, cfg.App.Reading.TopicRanking.ExpressionWeight} {
		if weight < 0 || weight > 100 {
			return fmt.Errorf("invalid reading topic ranking weight")
		}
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
	if err := validateWebConfig(cfg); err != nil {
		return err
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

func validateSSOConfig(cfg Config) error {
	google := cfg.App.Auth.SSO.Google
	googleAny := strings.TrimSpace(google.ClientID) != "" || strings.TrimSpace(google.ClientSecret) != "" || strings.TrimSpace(google.CallbackURL) != ""
	if googleAny && !googleSSOEnabled(cfg) && cfg.App.Environment == "production" {
		return fmt.Errorf("incomplete Google SSO configuration")
	}
	apple := cfg.App.Auth.SSO.Apple
	appleAny := strings.TrimSpace(apple.ClientID) != "" || strings.TrimSpace(apple.TeamID) != "" || strings.TrimSpace(apple.KeyID) != "" || strings.TrimSpace(apple.PrivateKey) != "" || strings.TrimSpace(apple.CallbackURL) != ""
	if appleAny && !appleSSOEnabled(cfg) && cfg.App.Environment == "production" {
		return fmt.Errorf("incomplete Apple SSO configuration")
	}
	if googleSSOEnabled(cfg) || appleSSOEnabled(cfg) {
		if len(cfg.App.Auth.SSO.AllowedExtensionIDs) == 0 {
			return fmt.Errorf("SSO extension ID allowlist is required")
		}
		seen := map[string]struct{}{}
		for _, id := range cfg.App.Auth.SSO.AllowedExtensionIDs {
			id = strings.ToLower(strings.TrimSpace(id))
			if !validChromeExtensionID(id) {
				return fmt.Errorf("invalid SSO extension ID %q", id)
			}
			if _, exists := seen[id]; exists {
				return fmt.Errorf("duplicate SSO extension ID %q", id)
			}
			seen[id] = struct{}{}
		}
	}
	providers := []struct {
		name      string
		enabled   bool
		callback  string
		endpoints []string
	}{
		{"Google", googleSSOEnabled(cfg), google.CallbackURL, []string{google.AuthorizationURL, google.TokenURL, google.JWKSURL}},
		{"Apple", appleSSOEnabled(cfg), apple.CallbackURL, []string{apple.AuthorizationURL, apple.TokenURL, apple.JWKSURL}},
	}
	for _, provider := range providers {
		if !provider.enabled {
			continue
		}
		requireHTTPS := cfg.App.Environment == "production" || provider.name == "Apple"
		if err := validateSSOURL(provider.callback, requireHTTPS); err != nil {
			return fmt.Errorf("invalid %s SSO callback: %w", provider.name, err)
		}
		if provider.name == "Apple" {
			u, _ := url.Parse(provider.callback)
			if strings.EqualFold(u.Hostname(), "localhost") || net.ParseIP(u.Hostname()) != nil {
				return fmt.Errorf("invalid Apple SSO callback: a public domain name is required")
			}
		}
		for _, endpoint := range provider.endpoints {
			if err := validateSSOURL(endpoint, cfg.App.Environment == "production"); err != nil {
				return fmt.Errorf("invalid %s SSO endpoint: %w", provider.name, err)
			}
		}
	}
	return nil
}

func validateWebConfig(cfg Config) error {
	web := cfg.App.Web
	if !web.Enabled {
		return nil
	}
	production := cfg.App.Environment == "production"
	if err := validateWebOrigin(web.PublicURL, production); err != nil {
		return fmt.Errorf("invalid web public URL: %w", err)
	}
	seen := map[string]struct{}{}
	for _, origin := range web.EffectiveOrigins() {
		if err := validateWebOrigin(origin, production); err != nil {
			return fmt.Errorf("invalid web origin: %w", err)
		}
		if _, exists := seen[origin]; exists {
			return fmt.Errorf("duplicate web origin %q", origin)
		}
		seen[origin] = struct{}{}
	}
	return nil
}

// validateWebOrigin accepts a bare http(s) origin exactly as browsers send it in
// the Origin header: no path, query, fragment, credentials or trailing slash.
func validateWebOrigin(raw string, production bool) error {
	u, err := url.Parse(raw)
	if err != nil || u.Host == "" || u.User != nil || u.Path != "" || u.RawQuery != "" || u.Fragment != "" || u.Opaque != "" {
		return fmt.Errorf("%q must be a bare origin such as https://vade.example", raw)
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return fmt.Errorf("%q must use http or https", raw)
	}
	if u.String() != raw || strings.ToLower(u.Host) != u.Host {
		return fmt.Errorf("%q must be lower-case and canonical", raw)
	}
	if production {
		host := u.Hostname()
		if u.Scheme != "https" || strings.EqualFold(host, "localhost") || net.ParseIP(host) != nil {
			return fmt.Errorf("%q must be an HTTPS public domain in production", raw)
		}
	}
	return nil
}

func validChromeExtensionID(id string) bool {
	if len(id) != 32 {
		return false
	}
	for _, ch := range id {
		if ch < 'a' || ch > 'p' {
			return false
		}
	}
	return true
}

func googleSSOEnabled(cfg Config) bool {
	g := cfg.App.Auth.SSO.Google
	return strings.TrimSpace(g.ClientID) != "" && strings.TrimSpace(g.ClientSecret) != "" && strings.TrimSpace(g.CallbackURL) != ""
}

func appleSSOEnabled(cfg Config) bool {
	a := cfg.App.Auth.SSO.Apple
	return strings.TrimSpace(a.ClientID) != "" && strings.TrimSpace(a.TeamID) != "" && strings.TrimSpace(a.KeyID) != "" && strings.TrimSpace(a.PrivateKey) != "" && strings.TrimSpace(a.CallbackURL) != ""
}

func validateSSOURL(raw string, requireHTTPS bool) error {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Host == "" || u.RawQuery != "" || u.Fragment != "" || (u.Scheme != "http" && u.Scheme != "https") {
		return fmt.Errorf("invalid URL")
	}
	if requireHTTPS && u.Scheme != "https" {
		return fmt.Errorf("HTTPS is required")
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

func (c Config) EffectiveReadingSources() []ReadingSourceConfig {
	if len(c.App.Reading.Sources) > 0 {
		out := make([]ReadingSourceConfig, len(c.App.Reading.Sources))
		copy(out, c.App.Reading.Sources)
		for i := range out {
			out[i].AllowedArticleHosts = append([]string(nil), out[i].AllowedArticleHosts...)
			out[i].Capabilities = append([]string(nil), effectiveReadingCapabilities(out[i])...)
		}
		return out
	}
	if !c.App.Reading.Enabled {
		return nil
	}
	// Rights-safe fallback for deployments that have not migrated to an explicit
	// source catalog. Do not silently re-enable proprietary publishers.
	return []ReadingSourceConfig{
		{
			ID: "federal-reserve", Type: "rss", Enabled: true, Publisher: "Board of Governors of the Federal Reserve System",
			FeedURL: "https://www.federalreserve.gov/feeds/press_all.xml", AllowedArticleHosts: []string{"federalreserve.gov"}, Language: "en",
			RightsStatus: readingRightsPublicDomain, RightsReference: "https://www.federalreserve.gov/disclaimer.htm",
			Capabilities: defaultReadingCapabilities(readingRightsPublicDomain),
			TimeoutMS:    c.App.Reading.TimeoutMS, CacheTTLMinutes: c.App.Reading.CacheTTLMinutes, MaxItems: c.App.Reading.MaxArticles,
		},
		{
			ID: "sec", Type: "rss", Enabled: true, Publisher: "U.S. SEC",
			FeedURL: "https://www.sec.gov/news/pressreleases.rss", AllowedArticleHosts: []string{"sec.gov"}, Language: "en",
			RightsStatus: readingRightsPublicDomain, RightsReference: "https://www.sec.gov/about/webmaster-frequently-asked-questions",
			Capabilities: defaultReadingCapabilities(readingRightsPublicDomain),
			TimeoutMS:    c.App.Reading.TimeoutMS, CacheTTLMinutes: c.App.Reading.CacheTTLMinutes, MaxItems: c.App.Reading.MaxArticles,
		},
	}
}

func validReadingRightsStatus(value string) bool {
	switch strings.ToLower(strings.TrimSpace(value)) {
	case readingRightsPublicDomain, readingRightsLicensed, readingRightsPermissionGranted, readingRightsRestricted, readingRightsUnverified:
		return true
	default:
		return false
	}
}

func readingRightsAllowUse(value string) bool {
	switch strings.ToLower(strings.TrimSpace(value)) {
	case readingRightsPublicDomain, readingRightsLicensed, readingRightsPermissionGranted:
		return true
	default:
		return false
	}
}

func defaultReadingCapabilities(rightsStatus string) []string {
	if readingRightsAllowUse(rightsStatus) {
		return []string{readingCapabilityDisplayExcerpt, readingCapabilityLocalLearning, readingCapabilityExternalSemantic}
	}
	return []string{readingCapabilityDisplayExcerpt}
}

func effectiveReadingCapabilities(source ReadingSourceConfig) []string {
	capabilities := normalizedReadingCapabilities(source.Capabilities)
	if len(capabilities) == 0 {
		capabilities = defaultReadingCapabilities(source.RightsStatus)
	}
	return capabilities
}

func (s ReadingSourceConfig) HasCapability(capability string) bool {
	capability = strings.ToLower(strings.TrimSpace(capability))
	for _, value := range effectiveReadingCapabilities(s) {
		if value == capability {
			return true
		}
	}
	return false
}

func normalizedReadingCapabilities(values []string) []string {
	seen := map[string]struct{}{}
	out := make([]string, 0, len(values))
	for _, raw := range values {
		value := strings.ToLower(strings.TrimSpace(raw))
		if value == "" {
			continue
		}
		if _, exists := seen[value]; exists {
			continue
		}
		seen[value] = struct{}{}
		out = append(out, value)
	}
	return out
}

func validateReadingCapabilities(source ReadingSourceConfig) (map[string]bool, error) {
	values := effectiveReadingCapabilities(source)
	out := make(map[string]bool, len(values))
	for _, capability := range values {
		switch capability {
		case readingCapabilityDisplayExcerpt, readingCapabilityLocalLearning, readingCapabilityExternalSemantic:
			out[capability] = true
		default:
			return nil, fmt.Errorf("invalid reading capability %q for source %q", capability, source.ID)
		}
	}
	return out, nil
}

func validReadingSourceID(value string) bool {
	value = strings.TrimSpace(value)
	if len(value) < 1 || len(value) > 40 {
		return false
	}
	for _, ch := range value {
		if (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch == '-' || ch == '_' {
			continue
		}
		return false
	}
	return true
}

func validReadingHost(value string) bool {
	value = strings.ToLower(strings.TrimSpace(value))
	if value == "" || strings.ContainsAny(value, "/:@?#") {
		return false
	}
	u, err := url.Parse("https://" + value)
	return err == nil && strings.EqualFold(u.Hostname(), value)
}

func (c Config) DSN() string {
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

// GoogleSSOEnabled reports whether the Google SSO provider has all required runtime credentials.
func (c Config) GoogleSSOEnabled() bool {
	return googleSSOEnabled(c)
}

// AppleSSOEnabled reports whether the Apple SSO provider has all required runtime credentials.
func (c Config) AppleSSOEnabled() bool {
	return appleSSOEnabled(c)
}
