package httpapi

import (
	"fmt"
	"strings"

	"github.com/gin-gonic/gin"
)

type responseMeta struct {
	Code      int    `json:"code"`
	Message   string `json:"message"`
	ErrorCode string `json:"error_code,omitempty"`
}

func writeOK(c *gin.Context, data any) {
	c.JSON(200, gin.H{"meta": responseMeta{Code: 200, Message: "Successful"}, "data": data})
}

func writeError(c *gin.Context, status int, message string) {
	code := stableErrorCode(status, message)
	c.JSON(status, gin.H{"meta": responseMeta{Code: status, Message: message, ErrorCode: code}, "message": message, "error_code": code})
}

func writeErrorWithData(c *gin.Context, status int, message string, data any) {
	code := stableErrorCode(status, message)
	c.JSON(status, gin.H{"meta": responseMeta{Code: status, Message: message, ErrorCode: code}, "message": message, "error_code": code, "data": data})
}

func stableErrorCode(status int, message string) string {
	message = strings.TrimSpace(message)
	if strings.HasPrefix(message, "VOCAB_") {
		return message
	}
	// #nosec G101 -- these are public API error messages mapped to machine codes; no credentials or secrets are stored here.
	if code, ok := map[string]string{
		"Invalid signup request":                   "AUTH_INVALID_SIGNUP",
		"Email already exists":                     "AUTH_EMAIL_EXISTS",
		"Could not create account":                 "AUTH_CREATE_ACCOUNT_FAILED",
		"Invalid sign-in request":                  "AUTH_INVALID_SIGNIN",
		"Invalid email or password":                "AUTH_INVALID_CREDENTIALS",
		"Could not create session":                 "AUTH_SESSION_FAILED",
		"Invalid refresh token":                    "AUTH_INVALID_REFRESH",
		"Could not revoke sessions":                "AUTH_REVOKE_SESSIONS_FAILED",
		"Could not list sessions":                  "AUTH_LIST_SESSIONS_FAILED",
		"Invalid session":                          "AUTH_INVALID_SESSION",
		"Could not revoke session":                 "AUTH_REVOKE_SESSION_FAILED",
		"Session not found":                        "AUTH_SESSION_NOT_FOUND",
		"Invalid password setup request":           "AUTH_INVALID_PASSWORD_SETUP",
		"Password is already set":                  "AUTH_PASSWORD_ALREADY_SET",
		"Could not create password":                "AUTH_PASSWORD_SETUP_FAILED",
		"Could not load password status":           "AUTH_PASSWORD_STATUS_FAILED",
		"Invalid password change request":          "AUTH_INVALID_PASSWORD_CHANGE",
		"Current password is incorrect":            "AUTH_CURRENT_PASSWORD_INVALID",
		"Password is not set":                      "AUTH_PASSWORD_NOT_SET",
		"Could not change password":                "AUTH_PASSWORD_CHANGE_FAILED",
		"Unauthorized":                             "AUTH_UNAUTHORIZED",
		"Rate limit exceeded":                      "RATE_LIMIT_EXCEEDED",
		"SSO provider is not available":            "SSO_PROVIDER_UNAVAILABLE",
		"Invalid SSO redirect":                     "SSO_INVALID_REDIRECT",
		"Could not start SSO":                      "SSO_START_FAILED",
		"Invalid or expired SSO attempt":           "SSO_ATTEMPT_INVALID",
		"Invalid SSO exchange":                     "SSO_EXCHANGE_INVALID",
		"Invalid or expired SSO exchange":          "SSO_EXCHANGE_EXPIRED",
		"Origin not allowed":                       "HTTP_ORIGIN_NOT_ALLOWED",
		"No web session":                           "AUTH_WEB_SESSION_MISSING",
		"Invalid web session":                      "AUTH_WEB_SESSION_INVALID",
		"Could not restore session":                "AUTH_WEB_RESTORE_FAILED",
		"Forbidden web request":                    "AUTH_WEB_FORBIDDEN",
		"Web app is not enabled":                   "WEB_DISABLED",
		"Invalid handoff":                          "AUTH_HANDOFF_INVALID",
		"Password setup requires SSO confirmation": "AUTH_PASSWORD_PROOF_REQUIRED",
		"Invalid or expired handoff":               "AUTH_HANDOFF_EXPIRED",
		"Could not create handoff":                 "AUTH_HANDOFF_FAILED",
		"Could not complete handoff":               "AUTH_HANDOFF_FAILED",
		"A session-bound access token is required": "AUTH_SESSION_REQUIRED",
		"Invalid limit":                            "HTTP_INVALID_LIMIT",
		"Internal error":                           "INTERNAL_ERROR",
		"Datasource unavailable":                   "SERVICE_DATASOURCE_UNAVAILABLE",
		"Database migrations unavailable":          "SERVICE_MIGRATIONS_UNAVAILABLE",
	}[message]; ok {
		return code
	}
	return fmt.Sprintf("HTTP_%d", status)
}
