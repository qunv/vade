// Package webui serves the React web app build (frontend/dist/web) from the API
// process, so the web app and /v1 share one origin (WEB_APP_PLAN.md §3.2).
//
// Development serves the build straight from disk (app.web.dir). Release builds
// embed it: copy frontend/dist/web into ./dist before `go build`. The committed
// dist/.keep keeps the embed pattern valid when no build is present.
package webui

import (
	"bytes"
	"embed"
	"io/fs"
	"net/http"
	"os"
	"path"
	"strings"
	"time"
)

//go:embed all:dist
var embedded embed.FS

// ContentSecurityPolicy is the policy the web build is written against: no inline
// scripts or styles, no third-party origins, no framing.
const ContentSecurityPolicy = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; " +
	"font-src 'self'; connect-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'self'; " +
	"form-action 'self'; frame-ancestors 'none'"

const (
	cacheImmutable  = "public, max-age=31536000, immutable"
	cacheRevalidate = "no-cache"
)

// Handler serves static files with an SPA fallback to index.html.
type Handler struct {
	fsys fs.FS
}

// New serves from dir when set, otherwise from the embedded build. A missing
// directory is not an error: development may start the API before the first
// frontend build, and requests then get a 503 explaining how to build it.
func New(dir string) *Handler {
	if strings.TrimSpace(dir) != "" {
		return newHandler(os.DirFS(dir))
	}
	sub, err := fs.Sub(embedded, "dist")
	if err != nil {
		panic(err) // the embed pattern guarantees dist exists
	}
	return newHandler(sub)
}

func newHandler(fsys fs.FS) *Handler { return &Handler{fsys: fsys} }

// Available reports whether a web build (index.html) can be served.
func (h *Handler) Available() bool {
	info, err := fs.Stat(h.fsys, "index.html")
	return err == nil && !info.IsDir()
}

func (h *Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	setSecurityHeaders(w.Header())
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	name := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
	if name != "" && name != "index.html" && fs.ValidPath(name) {
		if info, err := fs.Stat(h.fsys, name); err == nil && !info.IsDir() {
			h.serveFile(w, r, name, info.ModTime())
			return
		}
		if path.Ext(name) != "" {
			// A missing asset must not come back as HTML with a 200.
			w.Header().Set("Cache-Control", cacheRevalidate)
			http.NotFound(w, r)
			return
		}
	}
	h.serveIndex(w, r)
}

func (h *Handler) serveIndex(w http.ResponseWriter, r *http.Request) {
	data, err := fs.ReadFile(h.fsys, "index.html")
	if err != nil {
		w.Header().Set("Cache-Control", "no-store")
		http.Error(w, "Vade web build is not available. Run `make build-web`.", http.StatusServiceUnavailable)
		return
	}
	w.Header().Set("Cache-Control", cacheRevalidate)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	http.ServeContent(w, r, "index.html", time.Time{}, bytes.NewReader(data))
}

func (h *Handler) serveFile(w http.ResponseWriter, r *http.Request, name string, modTime time.Time) {
	data, err := fs.ReadFile(h.fsys, name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	if strings.HasPrefix(name, "assets/") {
		// Vite content-hashes everything under assets/, so these never change.
		w.Header().Set("Cache-Control", cacheImmutable)
	} else {
		w.Header().Set("Cache-Control", cacheRevalidate)
	}
	http.ServeContent(w, r, name, modTime, bytes.NewReader(data))
}

func setSecurityHeaders(h http.Header) {
	h.Set("Content-Security-Policy", ContentSecurityPolicy)
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("X-Frame-Options", "DENY")
	h.Set("Referrer-Policy", "same-origin")
	h.Set("Cross-Origin-Opener-Policy", "same-origin")
	h.Set("Permissions-Policy", "camera=(), geolocation=(), microphone=(self)")
}
