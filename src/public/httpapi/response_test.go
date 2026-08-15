package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestWriteErrorAddsStableCodeWithoutChangingMessage(t *testing.T) {
	gin.SetMode(gin.TestMode)
	tests := []struct {
		status  int
		message string
		code    string
	}{
		{http.StatusUnauthorized, "Invalid email or password", "AUTH_INVALID_CREDENTIALS"},
		{http.StatusBadRequest, "Invalid password setup request", "AUTH_INVALID_PASSWORD_SETUP"},
		{http.StatusConflict, "Password is already set", "AUTH_PASSWORD_ALREADY_SET"},
		{http.StatusBadRequest, "Invalid password change request", "AUTH_INVALID_PASSWORD_CHANGE"},
		{http.StatusForbidden, "Current password is incorrect", "AUTH_CURRENT_PASSWORD_INVALID"},
		{http.StatusConflict, "Password is not set", "AUTH_PASSWORD_NOT_SET"},
		{http.StatusConflict, errLibraryConflict, errLibraryConflict},
		{http.StatusInternalServerError, "Internal error", "INTERNAL_ERROR"},
		{http.StatusTeapot, "unmapped transport detail", "HTTP_418"},
	}
	for _, tt := range tests {
		t.Run(tt.code, func(t *testing.T) {
			recorder := httptest.NewRecorder()
			ctx, _ := gin.CreateTestContext(recorder)
			writeError(ctx, tt.status, tt.message)
			if recorder.Code != tt.status {
				t.Fatalf("status=%d want=%d", recorder.Code, tt.status)
			}
			var body struct {
				Message   string `json:"message"`
				ErrorCode string `json:"error_code"`
				Meta      struct {
					Code      int    `json:"code"`
					Message   string `json:"message"`
					ErrorCode string `json:"error_code"`
				} `json:"meta"`
			}
			if err := json.Unmarshal(recorder.Body.Bytes(), &body); err != nil {
				t.Fatal(err)
			}
			if body.Message != tt.message || body.Meta.Message != tt.message {
				t.Fatalf("message changed: %+v", body)
			}
			if body.ErrorCode != tt.code || body.Meta.ErrorCode != tt.code || body.Meta.Code != tt.status {
				t.Fatalf("error code response=%+v", body)
			}
		})
	}
}
