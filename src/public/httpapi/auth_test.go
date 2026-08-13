package httpapi

import (
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestRefreshTokenHashIsStableAndDoesNotExposeToken(t *testing.T) {
	raw := "refresh-token-secret"
	first := refreshTokenHash(raw)
	second := refreshTokenHash(raw)
	if first != second || len(first) != 64 || first == raw {
		t.Fatalf("unexpected refresh hash first=%q second=%q", first, second)
	}
	if first == refreshTokenHash(raw+"-other") {
		t.Fatal("different refresh tokens produced the same test hash")
	}
}

func TestIssuedTokensCarrySessionAndRejectWrongType(t *testing.T) {
	cfg := validConfigForTest()
	auth := newAuthAPI(nil, cfg)
	userID, sessionID := uuid.New(), uuid.New()
	now := time.Now().UTC().Truncate(time.Second)
	raw, err := auth.issueAt(userID, sessionID, tokenRefresh, now, now.Add(time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	claims, err := auth.parse(raw, tokenRefresh)
	if err != nil {
		t.Fatal(err)
	}
	parsedUser, parsedSession, ok := refreshIdentity(claims)
	if !ok || parsedUser != userID || parsedSession != sessionID || claims.ID == "" {
		t.Fatalf("claims=%+v", claims)
	}
	if _, err := auth.parse(raw, tokenAccess); err == nil {
		t.Fatal("refresh token was accepted as access token")
	}
}
