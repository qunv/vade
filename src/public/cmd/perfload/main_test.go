package main

import (
	"context"
	"math"
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"
	"time"
)

func TestParseConcurrenciesSortsAndDeduplicates(t *testing.T) {
	got, err := parseConcurrencies("50, 1,10,10")
	if err != nil {
		t.Fatal(err)
	}
	want := []int{1, 10, 50}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v want %v", got, want)
	}
}

func TestParseConcurrenciesRejectsInvalid(t *testing.T) {
	for _, value := range []string{"", "0", "1,nope", "10001"} {
		if _, err := parseConcurrencies(value); err == nil {
			t.Fatalf("expected %q to fail", value)
		}
	}
}

func TestFetchDBPoolMetricsAndDelta(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Vade-Ops-Token") != "ops-secret" {
			t.Fatalf("ops token=%q", r.Header.Get("X-Vade-Ops-Token"))
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"data":{"database":{"wait_count":17,"wait_duration_ms":245.5}}}`))
	}))
	defer server.Close()
	got, err := fetchDBPoolMetrics(context.Background(), server.Client(), server.URL, "ops-secret")
	if err != nil {
		t.Fatal(err)
	}
	if got.WaitCount != 17 || got.WaitDurationMS != 245.5 {
		t.Fatalf("metrics=%+v", got)
	}
	count, duration := dbWaitDelta(dbPoolMetrics{WaitCount: 10, WaitDurationMS: 100}, got)
	if count != 7 || duration != 145.5 {
		t.Fatalf("delta count=%d duration=%f", count, duration)
	}
}

func TestFetchDBPoolMetricsCanBeDisabled(t *testing.T) {
	got, err := fetchDBPoolMetrics(context.Background(), http.DefaultClient, "", "")
	if err != nil || got != (dbPoolMetrics{}) {
		t.Fatalf("metrics=%+v err=%v", got, err)
	}
}

func TestDBWaitDeltaClampsCounterReset(t *testing.T) {
	count, duration := dbWaitDelta(dbPoolMetrics{WaitCount: 10, WaitDurationMS: 100}, dbPoolMetrics{WaitCount: 2, WaitDurationMS: 20})
	if count != 0 || duration != 0 {
		t.Fatalf("delta count=%d duration=%f", count, duration)
	}
}

func TestPercentileUsesNearestRank(t *testing.T) {
	values := []time.Duration{time.Millisecond, 2 * time.Millisecond, 3 * time.Millisecond, 4 * time.Millisecond, 5 * time.Millisecond}
	if got := percentile(values, 0.50); got != 3*time.Millisecond {
		t.Fatalf("p50=%s", got)
	}
	if got := percentile(values, 0.95); got != 5*time.Millisecond {
		t.Fatalf("p95=%s", got)
	}
	if got := percentile(values, 1); got != 5*time.Millisecond {
		t.Fatalf("max=%s", got)
	}
}

func TestSummarizeCountsHTTPAndTransportErrors(t *testing.T) {
	result := summarize(endpoint{Name: "test", Path: "/test"}, 2, []sample{
		{Duration: time.Millisecond, Status: 200},
		{Duration: 2 * time.Millisecond, Status: 500},
		{Duration: 3 * time.Millisecond, Err: assertError{}},
	}, 10*time.Millisecond)
	if result.Successes != 1 || result.Errors != 2 {
		t.Fatalf("result=%+v", result)
	}
	if math.Abs(result.ErrorRate-(2.0/3.0)) > 1e-9 {
		t.Fatalf("error rate=%f", result.ErrorRate)
	}
	if result.Statuses["200"] != 1 || result.Statuses["500"] != 1 {
		t.Fatalf("statuses=%v", result.Statuses)
	}
}

type assertError struct{}

func (assertError) Error() string { return "boom" }
