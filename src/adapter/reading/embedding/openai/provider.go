package openai

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"strings"
	"time"
)

const (
	defaultEndpoint     = "https://api.openai.com/v1/embeddings"
	defaultModel        = "text-embedding-3-small"
	defaultTimeout      = 8 * time.Second
	defaultMaxBatchSize = 32
	maxBatchSize        = 64
	maxResponseBytes    = 8 * 1024 * 1024
)

type Config struct {
	Endpoint     string
	APIKey       string
	Model        string
	ModelVersion string
	Dimensions   int
	Timeout      time.Duration
	MaxBatchSize int
}

type Provider struct {
	endpoint     string
	apiKey       string
	model        string
	modelVersion string
	dimensions   int
	maxBatchSize int
	client       *http.Client
}

func NewProvider(cfg Config) *Provider {
	endpoint := strings.TrimSpace(cfg.Endpoint)
	if endpoint == "" {
		endpoint = defaultEndpoint
	}
	model := strings.TrimSpace(cfg.Model)
	if model == "" {
		model = defaultModel
	}
	modelVersion := strings.TrimSpace(cfg.ModelVersion)
	if modelVersion == "" {
		modelVersion = model
	}
	if cfg.Dimensions > 0 {
		modelVersion = fmt.Sprintf("%s:d%d", modelVersion, cfg.Dimensions)
	}
	timeout := cfg.Timeout
	if timeout <= 0 {
		timeout = defaultTimeout
	}
	batchSize := cfg.MaxBatchSize
	if batchSize <= 0 || batchSize > maxBatchSize {
		batchSize = defaultMaxBatchSize
	}
	return &Provider{
		endpoint: endpoint, apiKey: strings.TrimSpace(cfg.APIKey), model: model, modelVersion: modelVersion,
		dimensions: cfg.Dimensions, maxBatchSize: batchSize,
		client: &http.Client{Timeout: timeout, CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }},
	}
}

func (p *Provider) ModelVersion() string {
	if p == nil {
		return ""
	}
	return p.modelVersion
}

func (p *Provider) Embed(ctx context.Context, texts []string) ([][]float32, error) {
	if p == nil || p.endpoint == "" || p.apiKey == "" || p.model == "" {
		return nil, errors.New("reading semantic provider is not configured")
	}
	if len(texts) == 0 {
		return [][]float32{}, nil
	}
	if len(texts) > p.maxBatchSize {
		return nil, fmt.Errorf("embedding batch exceeds limit %d", p.maxBatchSize)
	}
	for _, text := range texts {
		if strings.TrimSpace(text) == "" {
			return nil, errors.New("embedding input must not be blank")
		}
	}
	requestBody := embeddingRequest{Model: p.model, Input: texts, EncodingFormat: "float"}
	if p.dimensions > 0 {
		requestBody.Dimensions = p.dimensions
	}
	payload, err := json.Marshal(requestBody)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, p.endpoint, bytes.NewReader(payload))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+p.apiKey)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", "Vade-Reading/1.0")
	resp, err := p.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("reading semantic provider returned status %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes+1))
	if err != nil {
		return nil, err
	}
	if len(body) > maxResponseBytes {
		return nil, errors.New("reading semantic response exceeded size limit")
	}
	var decoded embeddingResponse
	if err := json.Unmarshal(body, &decoded); err != nil {
		return nil, fmt.Errorf("decode reading semantic response: %w", err)
	}
	if len(decoded.Data) != len(texts) {
		return nil, errors.New("reading semantic response count mismatch")
	}
	vectors := make([][]float32, len(texts))
	dimension := 0
	for _, item := range decoded.Data {
		if item.Index < 0 || item.Index >= len(vectors) || vectors[item.Index] != nil || len(item.Embedding) == 0 {
			return nil, errors.New("reading semantic response index is invalid")
		}
		if dimension == 0 {
			dimension = len(item.Embedding)
		} else if len(item.Embedding) != dimension {
			return nil, errors.New("reading semantic response dimension mismatch")
		}
		for _, value := range item.Embedding {
			if math.IsNaN(float64(value)) || math.IsInf(float64(value), 0) {
				return nil, errors.New("reading semantic response contains invalid vector")
			}
		}
		vectors[item.Index] = append([]float32(nil), item.Embedding...)
	}
	return vectors, nil
}

type embeddingRequest struct {
	Model          string   `json:"model"`
	Input          []string `json:"input"`
	EncodingFormat string   `json:"encoding_format"`
	Dimensions     int      `json:"dimensions,omitempty"`
}

type embeddingResponse struct {
	Data []struct {
		Index     int       `json:"index"`
		Embedding []float32 `json:"embedding"`
	} `json:"data"`
}
