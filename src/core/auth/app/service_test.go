package app

import "testing"

func TestRefreshTokenHashAndLegacySessionIDAreStable(t *testing.T) {
	raw := "refresh-token-secret"
	first := refreshTokenHash(raw)
	second := refreshTokenHash(raw)
	if first != second || len(first) != 64 || first == raw || constantHashEqual(first, refreshTokenHash(raw+"-other")) {
		t.Fatalf("unexpected refresh hash first=%q second=%q", first, second)
	}
	id := legacyRefreshSessionID(raw)
	if id != legacyRefreshSessionID(raw) || id == legacyRefreshSessionID(raw+"-other") {
		t.Fatalf("legacy session id is not deterministic: %s", id)
	}
}

func TestValidEmailMatchesProviderIdentityContract(t *testing.T) {
	if !validEmail("learner@example.com") {
		t.Fatal("valid email rejected")
	}
	for _, value := range []string{"", "not-an-email", "Display <learner@example.com>"} {
		if validEmail(value) {
			t.Fatalf("invalid email accepted: %q", value)
		}
	}
}
