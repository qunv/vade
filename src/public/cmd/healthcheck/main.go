package main

import (
	"fmt"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
)

func main() {
	url := strings.TrimSpace(os.Getenv("VADE_HEALTHCHECK_URL"))
	if url == "" {
		port := strings.TrimSpace(os.Getenv("VADE_PORT"))
		if port == "" {
			port = "18081"
		}
		if _, err := strconv.Atoi(port); err != nil {
			fmt.Fprintln(os.Stderr, "invalid VADE_PORT")
			os.Exit(2)
		}
		url = "http://127.0.0.1:" + port + "/actuator/live"
	}
	client := &http.Client{Timeout: 2 * time.Second}
	response, err := client.Get(url)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	defer response.Body.Close()
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		fmt.Fprintf(os.Stderr, "healthcheck status=%d\n", response.StatusCode)
		os.Exit(1)
	}
}
