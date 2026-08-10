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
	portRaw := strings.TrimSpace(os.Getenv("VADE_PORT"))
	if portRaw == "" {
		portRaw = "18081"
	}
	port, err := strconv.Atoi(portRaw)
	if err != nil || port < 1 || port > 65535 {
		fmt.Fprintln(os.Stderr, "invalid VADE_PORT")
		os.Exit(2)
	}
	target := fmt.Sprintf("http://127.0.0.1:%d/actuator/live", port)
	client := &http.Client{Timeout: 2 * time.Second}
	// #nosec G704 -- host/path are hard-coded loopback constants; only a validated numeric port varies.
	response, err := client.Get(target)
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
