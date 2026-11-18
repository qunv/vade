package webui

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

func testBuild() fstest.MapFS {
	return fstest.MapFS{
		"index.html":               {Data: []byte(`<!doctype html><div id="root"></div>`)},
		"assets/index-abc123.js":   {Data: []byte(`console.log("vade")`)},
		"assets/index-abc123.css":  {Data: []byte(`body{}`)},
		"manifest.webmanifest":     {Data: []byte(`{}`)},
		"assets/nested/dir/x.json": {Data: []byte(`{}`)},
	}
}

func get(h http.Handler, method, target string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(method, target, nil))
	return rec
}

func TestSPARoutesFallBackToIndex(t *testing.T) {
	h := newHandler(testBuild())
	for _, target := range []string{"/", "/home", "/library/123?tab=word", "/index.html", "/grammar/group/a%2Fb", "/assets/nested"} {
		rec := get(h, http.MethodGet, target)
		if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `id="root"`) {
			t.Errorf("%s: code=%d body=%q", target, rec.Code, rec.Body.String())
		}
		if rec.Header().Get("Cache-Control") != "no-cache" || !strings.HasPrefix(rec.Header().Get("Content-Type"), "text/html") {
			t.Errorf("%s: headers=%v", target, rec.Header())
		}
	}
}

func TestHashedAssetsAreImmutableAndTyped(t *testing.T) {
	h := newHandler(testBuild())
	rec := get(h, http.MethodGet, "/assets/index-abc123.js")
	if rec.Code != http.StatusOK || rec.Body.String() != `console.log("vade")` {
		t.Fatalf("code=%d body=%q", rec.Code, rec.Body.String())
	}
	if rec.Header().Get("Cache-Control") != cacheImmutable || !strings.Contains(rec.Header().Get("Content-Type"), "javascript") {
		t.Fatalf("headers=%v", rec.Header())
	}
	if css := get(h, http.MethodGet, "/assets/index-abc123.css"); !strings.HasPrefix(css.Header().Get("Content-Type"), "text/css") {
		t.Fatalf("css content-type=%q", css.Header().Get("Content-Type"))
	}
	if root := get(h, http.MethodGet, "/manifest.webmanifest"); root.Code != http.StatusOK || root.Header().Get("Cache-Control") != "no-cache" {
		t.Fatalf("unhashed root file code=%d cache=%q", root.Code, root.Header().Get("Cache-Control"))
	}
}

func TestMissingAssetIsNotFoundNotHTML(t *testing.T) {
	h := newHandler(testBuild())
	for _, target := range []string{"/assets/missing.js", "/favicon.ico", "/robots.txt"} {
		rec := get(h, http.MethodGet, target)
		if rec.Code != http.StatusNotFound || strings.Contains(rec.Body.String(), `id="root"`) {
			t.Errorf("%s: code=%d body=%q", target, rec.Code, rec.Body.String())
		}
	}
}

func TestPathTraversalStaysInsideBuild(t *testing.T) {
	h := newHandler(testBuild())
	for _, target := range []string{"/../../etc/passwd", "/assets/../../../go.mod", "/%2e%2e/%2e%2e/etc/passwd"} {
		rec := get(h, http.MethodGet, target)
		if rec.Code == http.StatusOK && !strings.Contains(rec.Body.String(), `id="root"`) {
			t.Errorf("%s escaped the build: %q", target, rec.Body.String())
		}
	}
}

func TestOnlyGetAndHeadAreServed(t *testing.T) {
	h := newHandler(testBuild())
	if rec := get(h, http.MethodHead, "/home"); rec.Code != http.StatusOK {
		t.Fatalf("HEAD code=%d", rec.Code)
	}
	if rec := get(h, http.MethodPost, "/home"); rec.Code != http.StatusMethodNotAllowed || rec.Header().Get("Allow") != "GET, HEAD" {
		t.Fatalf("POST code=%d allow=%q", rec.Code, rec.Header().Get("Allow"))
	}
}

func TestSecurityHeadersOnEveryResponse(t *testing.T) {
	h := newHandler(testBuild())
	for _, target := range []string{"/", "/assets/index-abc123.js", "/assets/missing.js"} {
		headers := get(h, http.MethodGet, target).Header()
		if headers.Get("Content-Security-Policy") != ContentSecurityPolicy || headers.Get("X-Content-Type-Options") != "nosniff" ||
			headers.Get("X-Frame-Options") != "DENY" || headers.Get("Referrer-Policy") != "same-origin" {
			t.Errorf("%s: headers=%v", target, headers)
		}
	}
	if strings.Contains(ContentSecurityPolicy, "unsafe-inline") || strings.Contains(ContentSecurityPolicy, "unsafe-eval") {
		t.Fatal("CSP must not allow inline or eval")
	}
}

func TestMissingBuildReturnsServiceUnavailable(t *testing.T) {
	h := newHandler(fstest.MapFS{".keep": {Data: []byte("x")}})
	if h.Available() {
		t.Fatal("build without index.html must not be available")
	}
	rec := get(h, http.MethodGet, "/home")
	if rec.Code != http.StatusServiceUnavailable || !strings.Contains(rec.Body.String(), "make build-web") {
		t.Fatalf("code=%d body=%q", rec.Code, rec.Body.String())
	}
}

func TestNewServesFromDiskOrEmbeddedBuild(t *testing.T) {
	dir := t.TempDir()
	if New(dir).Available() {
		t.Fatal("empty dir must not be available")
	}
	missing := New(dir + "/does-not-exist")
	if rec := get(missing, http.MethodGet, "/"); rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("missing dir code=%d", rec.Code)
	}
	// The repository only commits dist/.keep, so the embedded build is empty here.
	if rec := get(New(""), http.MethodGet, "/.keep"); rec.Code != http.StatusOK {
		t.Fatalf("embedded dist/.keep code=%d", rec.Code)
	}
}
