package httpapi

import (
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestBearerAcceptsCaseInsensitiveSchemeAndTrimsToken(t *testing.T) {
	recorder := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(recorder)
	ctx.Request = httptest.NewRequest("GET", "/", nil)
	ctx.Request.Header.Set("Authorization", "bEaReR   token-value  ")
	if got := bearer(ctx); got != "token-value" {
		t.Fatalf("bearer=%q", got)
	}
	ctx.Request.Header.Set("Authorization", "Basic token-value")
	if got := bearer(ctx); got != "" {
		t.Fatalf("unexpected bearer=%q", got)
	}
}
