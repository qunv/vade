package openai

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestProviderEmbedsBatchAndRestoresResponseIndexOrder(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if got := r.Header.Get("Authorization"); got != "Bearer test-secret" {
			t.Fatalf("authorization=%q", got)
		}
		var payload embeddingRequest
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			t.Fatal(err)
		}
		if payload.Model != "text-embedding-3-small" || payload.Dimensions != 3 || payload.EncodingFormat != "float" || len(payload.Input) != 2 {
			t.Fatalf("payload=%+v", payload)
		}
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, `{"data":[{"index":1,"embedding":[0,1,0]},{"index":0,"embedding":[1,0,0]}]}`)
	}))
	defer server.Close()

	provider := NewProvider(Config{Endpoint: server.URL, APIKey: "test-secret", Model: "text-embedding-3-small", ModelVersion: "fixture-2026-08", Dimensions: 3, Timeout: time.Second, MaxBatchSize: 4})
	vectors, err := provider.Embed(context.Background(), []string{"first", "second"})
	if err != nil {
		t.Fatal(err)
	}
	if provider.ModelVersion() != "fixture-2026-08:d3" || len(vectors) != 2 || vectors[0][0] != 1 || vectors[1][1] != 1 {
		t.Fatalf("version=%q vectors=%v", provider.ModelVersion(), vectors)
	}
}

func TestProviderDoesNotForwardAuthorizationAcrossRedirect(t *testing.T) {
	var destinationHits atomic.Int32
	destination := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		destinationHits.Add(1)
		if r.Header.Get("Authorization") != "" {
			t.Error("authorization leaked to redirect destination")
		}
		w.WriteHeader(http.StatusOK)
	}))
	defer destination.Close()
	origin := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, destination.URL, http.StatusTemporaryRedirect)
	}))
	defer origin.Close()

	provider := NewProvider(Config{Endpoint: origin.URL, APIKey: "test-secret", ModelVersion: "fixture-v1", Timeout: time.Second})
	if _, err := provider.Embed(context.Background(), []string{"public reading text"}); err == nil || !strings.Contains(err.Error(), "307") {
		t.Fatalf("expected redirect status failure, got %v", err)
	}
	if destinationHits.Load() != 0 {
		t.Fatalf("redirect destination hits=%d", destinationHits.Load())
	}
}

func TestProviderRejectsMalformedOrMismatchedResponses(t *testing.T) {
	cases := []struct {
		name string
		body string
	}{
		{name: "count", body: `{"data":[]}`},
		{name: "duplicate_index", body: `{"data":[{"index":0,"embedding":[1,0]},{"index":0,"embedding":[0,1]}]}`},
		{name: "dimension", body: `{"data":[{"index":0,"embedding":[1,0]},{"index":1,"embedding":[0,1,2]}]}`},
		{name: "malformed", body: `{`},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(tc.body)) }))
			defer server.Close()
			provider := NewProvider(Config{Endpoint: server.URL, APIKey: "test-secret", ModelVersion: "fixture-v1", Timeout: time.Second})
			if _, err := provider.Embed(context.Background(), []string{"one", "two"}); err == nil {
				t.Fatal("expected invalid response failure")
			}
		})
	}
}

func TestProviderRequiresSecretAndBoundsBatch(t *testing.T) {
	provider := NewProvider(Config{Endpoint: "https://example.invalid", ModelVersion: "fixture-v1", MaxBatchSize: 1})
	if _, err := provider.Embed(context.Background(), []string{"one"}); err == nil {
		t.Fatal("expected missing API key failure")
	}
	provider = NewProvider(Config{Endpoint: "https://example.invalid", APIKey: "secret", ModelVersion: "fixture-v1", MaxBatchSize: 1})
	if _, err := provider.Embed(context.Background(), []string{"one", "two"}); err == nil {
		t.Fatal("expected batch limit failure")
	}
}
