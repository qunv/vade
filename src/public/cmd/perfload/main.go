package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

type endpoint struct {
	Name string `json:"name"`
	Path string `json:"path"`
}

type sample struct {
	Duration time.Duration
	Status   int
	Err      error
}

type workloadResult struct {
	Endpoint              string         `json:"endpoint"`
	Path                  string         `json:"path"`
	Concurrency           int            `json:"concurrency"`
	Requests              int            `json:"requests"`
	Successes             int            `json:"successes"`
	Errors                int            `json:"errors"`
	ErrorRate             float64        `json:"error_rate"`
	RequestsPerSec        float64        `json:"requests_per_second"`
	P50MS                 float64        `json:"p50_ms"`
	P95MS                 float64        `json:"p95_ms"`
	P99MS                 float64        `json:"p99_ms"`
	MaxMS                 float64        `json:"max_ms"`
	ElapsedMS             float64        `json:"elapsed_ms"`
	DBWaitCountDelta      int64          `json:"db_wait_count_delta"`
	DBWaitDurationMSDelta float64        `json:"db_wait_duration_ms_delta"`
	Statuses              map[string]int `json:"statuses"`
}

type dbPoolMetrics struct {
	WaitCount      int64   `json:"wait_count"`
	WaitDurationMS float64 `json:"wait_duration_ms"`
}

type report struct {
	GeneratedAt   time.Time        `json:"generated_at"`
	BaseURL       string           `json:"base_url"`
	Requests      int              `json:"requests_per_workload"`
	Warmup        int              `json:"warmup_requests"`
	Concurrencies []int            `json:"concurrencies"`
	Results       []workloadResult `json:"results"`
}

func main() {
	var (
		baseURL        = flag.String("base-url", "", "Vade API base URL")
		token          = flag.String("token", "", "Bearer access token (prefer VADE_PERF_ACCESS_TOKEN to avoid process-argument exposure)")
		detailID       = flag.String("detail-id", "", "User vocabulary ID used by the detail workload")
		concurrencyRaw = flag.String("concurrency", "1,10", "Comma-separated concurrency levels")
		requests       = flag.Int("requests", 100, "Requests per endpoint/concurrency workload")
		warmup         = flag.Int("warmup", 5, "Warm-up requests per endpoint")
		timeout        = flag.Duration("timeout", 30*time.Second, "HTTP client timeout")
		jsonPath       = flag.String("json", "", "Optional JSON report output path")
		metricsPath    = flag.String("metrics-path", "", "Optional API metrics path used to attribute database-pool waits per workload")
	)
	flag.Parse()

	accessToken := strings.TrimSpace(*token)
	if accessToken == "" {
		accessToken = strings.TrimSpace(os.Getenv("VADE_PERF_ACCESS_TOKEN"))
	}
	if strings.TrimSpace(*baseURL) == "" || accessToken == "" || strings.TrimSpace(*detailID) == "" {
		fatal(errors.New("base-url, access token (VADE_PERF_ACCESS_TOKEN or -token), and detail-id are required"))
	}
	if *requests < 1 || *warmup < 0 || *timeout <= 0 {
		fatal(errors.New("requests must be positive, warmup non-negative, and timeout positive"))
	}
	concurrencies, err := parseConcurrencies(*concurrencyRaw)
	if err != nil {
		fatal(err)
	}
	if *requests < concurrencies[len(concurrencies)-1] {
		fatal(fmt.Errorf("requests (%d) must be >= highest concurrency (%d)", *requests, concurrencies[len(concurrencies)-1]))
	}

	endpoints := []endpoint{
		{Name: "home", Path: "/v1/home"},
		{Name: "study_queue", Path: "/v1/study/queue?limit=20"},
		{Name: "progress", Path: "/v1/progress/overview"},
		{Name: "library", Path: "/v1/library?status=ACTIVE&sort=recent&limit=20"},
		{Name: "vocabulary_detail", Path: "/v1/vocabulary/" + strings.TrimSpace(*detailID)},
	}

	maxConcurrency := concurrencies[len(concurrencies)-1]
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.MaxIdleConns = maxConcurrency * 2
	transport.MaxIdleConnsPerHost = maxConcurrency
	transport.MaxConnsPerHost = maxConcurrency
	transport.IdleConnTimeout = 90 * time.Second
	client := &http.Client{Transport: transport, Timeout: *timeout}
	defer transport.CloseIdleConnections()

	base := strings.TrimRight(strings.TrimSpace(*baseURL), "/")
	metricsURL := ""
	if path := strings.TrimSpace(*metricsPath); path != "" {
		if !strings.HasPrefix(path, "/") {
			fatal(errors.New("metrics-path must start with /"))
		}
		metricsURL = base + path
	}
	opsToken := strings.TrimSpace(os.Getenv("VADE_PERF_OPS_TOKEN"))
	for _, ep := range endpoints {
		for i := 0; i < *warmup; i++ {
			one := issueRequest(context.Background(), client, base+ep.Path, accessToken)
			if one.Err != nil || one.Status < 200 || one.Status >= 300 {
				fatal(fmt.Errorf("warmup failed endpoint=%s status=%d err=%v", ep.Name, one.Status, one.Err))
			}
		}
	}

	out := report{
		GeneratedAt:   time.Now().UTC(),
		BaseURL:       base,
		Requests:      *requests,
		Warmup:        *warmup,
		Concurrencies: concurrencies,
		Results:       make([]workloadResult, 0, len(endpoints)*len(concurrencies)),
	}

	printHeader()
	for _, ep := range endpoints {
		for _, concurrency := range concurrencies {
			before, err := fetchDBPoolMetrics(context.Background(), client, metricsURL, opsToken)
			if err != nil {
				fatal(fmt.Errorf("read database metrics before endpoint=%s concurrency=%d: %w", ep.Name, concurrency, err))
			}
			result := runWorkload(client, base, accessToken, ep, concurrency, *requests)
			after, err := fetchDBPoolMetrics(context.Background(), client, metricsURL, opsToken)
			if err != nil {
				fatal(fmt.Errorf("read database metrics after endpoint=%s concurrency=%d: %w", ep.Name, concurrency, err))
			}
			result.DBWaitCountDelta, result.DBWaitDurationMSDelta = dbWaitDelta(before, after)
			out.Results = append(out.Results, result)
			printResult(result)
		}
	}

	if strings.TrimSpace(*jsonPath) != "" {
		if err := writeJSON(*jsonPath, out); err != nil {
			fatal(err)
		}
	}
}

func parseConcurrencies(raw string) ([]int, error) {
	parts := strings.Split(raw, ",")
	seen := make(map[int]struct{}, len(parts))
	values := make([]int, 0, len(parts))
	for _, part := range parts {
		value, err := strconv.Atoi(strings.TrimSpace(part))
		if err != nil || value < 1 || value > 10000 {
			return nil, fmt.Errorf("invalid concurrency %q", part)
		}
		if _, ok := seen[value]; ok {
			continue
		}
		seen[value] = struct{}{}
		values = append(values, value)
	}
	if len(values) == 0 {
		return nil, errors.New("at least one concurrency is required")
	}
	sort.Ints(values)
	return values, nil
}

func runWorkload(client *http.Client, baseURL, token string, ep endpoint, concurrency, requests int) workloadResult {
	samples := make([]sample, requests)
	var next atomic.Int64
	startGate := make(chan struct{})
	var ready sync.WaitGroup
	var wg sync.WaitGroup
	ready.Add(concurrency)
	wg.Add(concurrency)
	for worker := 0; worker < concurrency; worker++ {
		go func() {
			defer wg.Done()
			ready.Done()
			<-startGate
			for {
				index := int(next.Add(1)) - 1
				if index >= requests {
					return
				}
				samples[index] = issueRequest(context.Background(), client, baseURL+ep.Path, token)
			}
		}()
	}
	ready.Wait()
	started := time.Now()
	close(startGate)
	wg.Wait()
	return summarize(ep, concurrency, samples, time.Since(started))
}

func fetchDBPoolMetrics(ctx context.Context, client *http.Client, url, opsToken string) (dbPoolMetrics, error) {
	if strings.TrimSpace(url) == "" {
		return dbPoolMetrics{}, nil
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return dbPoolMetrics{}, err
	}
	if strings.TrimSpace(opsToken) != "" {
		req.Header.Set("X-Vade-Ops-Token", opsToken)
	}
	resp, err := client.Do(req)
	if err != nil {
		return dbPoolMetrics{}, err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		_, _ = io.Copy(io.Discard, resp.Body)
		return dbPoolMetrics{}, fmt.Errorf("metrics status %d", resp.StatusCode)
	}
	var envelope struct {
		Data struct {
			Database *dbPoolMetrics `json:"database"`
		} `json:"data"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&envelope); err != nil {
		return dbPoolMetrics{}, err
	}
	if envelope.Data.Database == nil {
		return dbPoolMetrics{}, errors.New("metrics response is missing database pool stats")
	}
	return *envelope.Data.Database, nil
}

func dbWaitDelta(before, after dbPoolMetrics) (int64, float64) {
	count := after.WaitCount - before.WaitCount
	duration := after.WaitDurationMS - before.WaitDurationMS
	if count < 0 {
		count = 0
	}
	if duration < 0 {
		duration = 0
	}
	return count, duration
}

func issueRequest(ctx context.Context, client *http.Client, url, token string) sample {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return sample{Err: err}
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Accept", "application/json")
	started := time.Now()
	resp, err := client.Do(req)
	if err != nil {
		return sample{Duration: time.Since(started), Err: err}
	}
	defer resp.Body.Close()
	_, drainErr := io.Copy(io.Discard, resp.Body)
	duration := time.Since(started)
	if drainErr != nil {
		return sample{Duration: duration, Status: resp.StatusCode, Err: drainErr}
	}
	return sample{Duration: duration, Status: resp.StatusCode}
}

func summarize(ep endpoint, concurrency int, samples []sample, elapsed time.Duration) workloadResult {
	durations := make([]time.Duration, 0, len(samples))
	statuses := make(map[string]int)
	errorsCount := 0
	for _, current := range samples {
		durations = append(durations, current.Duration)
		if current.Status > 0 {
			statuses[strconv.Itoa(current.Status)]++
		}
		if current.Err != nil || current.Status < 200 || current.Status >= 300 {
			errorsCount++
		}
	}
	sort.Slice(durations, func(i, j int) bool { return durations[i] < durations[j] })
	requests := len(samples)
	successes := requests - errorsCount
	result := workloadResult{
		Endpoint:    ep.Name,
		Path:        ep.Path,
		Concurrency: concurrency,
		Requests:    requests,
		Successes:   successes,
		Errors:      errorsCount,
		Statuses:    statuses,
		P50MS:       durationMS(percentile(durations, 0.50)),
		P95MS:       durationMS(percentile(durations, 0.95)),
		P99MS:       durationMS(percentile(durations, 0.99)),
		MaxMS:       durationMS(percentile(durations, 1.00)),
		ElapsedMS:   durationMS(elapsed),
	}
	if requests > 0 {
		result.ErrorRate = float64(errorsCount) / float64(requests)
	}
	if elapsed > 0 {
		result.RequestsPerSec = float64(requests) / elapsed.Seconds()
	}
	return result
}

func percentile(sorted []time.Duration, p float64) time.Duration {
	if len(sorted) == 0 {
		return 0
	}
	if p <= 0 {
		return sorted[0]
	}
	if p >= 1 {
		return sorted[len(sorted)-1]
	}
	index := int(float64(len(sorted))*p+0.999999999) - 1
	if index < 0 {
		index = 0
	}
	if index >= len(sorted) {
		index = len(sorted) - 1
	}
	return sorted[index]
}

func durationMS(value time.Duration) float64 {
	return float64(value) / float64(time.Millisecond)
}

func printHeader() {
	fmt.Printf("%-18s %5s %8s %8s %7s %9s %10s %10s %10s %10s %9s %12s\n", "endpoint", "conc", "requests", "errors", "err%", "req/s", "p50(ms)", "p95(ms)", "p99(ms)", "max(ms)", "db_wait", "db_wait(ms)")
}

func printResult(result workloadResult) {
	fmt.Printf("%-18s %5d %8d %8d %6.2f%% %9.1f %10.2f %10.2f %10.2f %10.2f %9d %12.2f\n",
		result.Endpoint, result.Concurrency, result.Requests, result.Errors, result.ErrorRate*100,
		result.RequestsPerSec, result.P50MS, result.P95MS, result.P99MS, result.MaxMS,
		result.DBWaitCountDelta, result.DBWaitDurationMSDelta)
}

func writeJSON(path string, value report) error {
	directory := filepath.Dir(path)
	if err := os.MkdirAll(directory, 0o750); err != nil {
		return err
	}
	root, err := os.OpenRoot(directory)
	if err != nil {
		return err
	}
	defer root.Close()
	file, err := root.OpenFile(filepath.Base(path), os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o600)
	if err != nil {
		return err
	}
	defer file.Close()
	if err := file.Chmod(0o600); err != nil {
		return err
	}
	encoder := json.NewEncoder(file)
	encoder.SetIndent("", "  ")
	return encoder.Encode(value)
}

func fatal(err error) {
	fmt.Fprintln(os.Stderr, "perfload:", err)
	os.Exit(1)
}
