package local

import (
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v4"
	"github.com/google/uuid"
	"vade.dev/core/auth/model"
)

func TestIssuedTokensCarrySessionAndRejectWrongType(t *testing.T) {
	manager := NewTokenManager(strings.Repeat("t", 32))
	userID, sessionID := uuid.New(), uuid.New()
	now := time.Now().UTC().Truncate(time.Second)
	raw, err := manager.Issue(userID, sessionID, model.TokenRefresh, now, now.Add(time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	claims, err := manager.Parse(raw, model.TokenRefresh)
	if err != nil {
		t.Fatal(err)
	}
	if claims.UserID != userID || claims.SessionID != sessionID || !claims.HasSession || claims.ID == "" {
		t.Fatalf("claims=%+v", claims)
	}
	if _, err := manager.Parse(raw, model.TokenAccess); err == nil {
		t.Fatal("refresh token was accepted as access token")
	}
}

func TestParsePreservesMalformedSessionForApplicationPolicy(t *testing.T) {
	manager := NewTokenManager(strings.Repeat("t", 32))
	userID := uuid.New()
	now := time.Now().UTC().Truncate(time.Second)
	claims := tokenClaims{
		Type: string(model.TokenAccess), SessionID: "malformed-session",
		RegisteredClaims: jwt.RegisteredClaims{
			ID: uuid.NewString(), Subject: userID.String(), IssuedAt: jwt.NewNumericDate(now), ExpiresAt: jwt.NewNumericDate(now.Add(time.Hour)),
		},
	}
	raw, err := jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(manager.secret)
	if err != nil {
		t.Fatal(err)
	}
	parsed, err := manager.Parse(raw, model.TokenAccess)
	if err != nil {
		t.Fatal(err)
	}
	if parsed.UserID != userID || parsed.HasSession || parsed.SessionIDRaw != "malformed-session" {
		t.Fatalf("claims=%+v", parsed)
	}
}
