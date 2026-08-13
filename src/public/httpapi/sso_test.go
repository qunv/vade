package httpapi

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/x509"
	"encoding/pem"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v4"
)

func TestClientRedirectURIOnlyAcceptsChromeIdentityCallback(t *testing.T) {
	valid := "https://abcdefghijklmnopabcdefghijklmnop.chromiumapp.org/vade-sso"
	if err := validateClientRedirectURI(valid); err != nil {
		t.Fatalf("valid redirect rejected: %v", err)
	}
	for _, raw := range []string{
		"http://abcdefghijklmnopabcdefghijklmnop.chromiumapp.org/vade-sso",
		"https://example.com/vade-sso",
		"https://abcdefghijklmnopabcdefghijklmnop.chromiumapp.org/other",
		valid + "?code=attacker",
	} {
		if err := validateClientRedirectURI(raw); err == nil {
			t.Fatalf("unsafe redirect accepted: %s", raw)
		}
	}
}

func TestConfiguredSSORedirectMustBelongToVadeExtension(t *testing.T) {
	cfg := validConfigForTest()
	cfg.App.Auth.SSO.AllowedExtensionIDs = []string{"abcdefghijklmnopabcdefghijklmnop"}
	auth := newAuthAPIForTest(nil, cfg)
	if err := auth.validateClientRedirectURI("https://abcdefghijklmnopabcdefghijklmnop.chromiumapp.org/vade-sso"); err != nil {
		t.Fatalf("allowed extension rejected: %v", err)
	}
	if err := auth.validateClientRedirectURI("https://pppppppppppppppppppppppppppppppp.chromiumapp.org/vade-sso"); err == nil {
		t.Fatal("unlisted Chrome extension redirect was accepted")
	}
}

func TestAuthorizationURLsUseProviderSpecificReplayProtection(t *testing.T) {
	cfg := validConfigForTest()
	applyConfigDefaults(&cfg)
	cfg.App.Auth.SSO.Google.ClientID = "google-client"
	cfg.App.Auth.SSO.Google.ClientSecret = strings.Repeat("g", 24)
	cfg.App.Auth.SSO.Google.CallbackURL = "https://api.example.com/v1/auth/sso/google/callback"
	cfg.App.Auth.SSO.Apple.ClientID = "com.example.web"
	cfg.App.Auth.SSO.Apple.TeamID = "TEAMID"
	cfg.App.Auth.SSO.Apple.KeyID = "KEYID"
	cfg.App.Auth.SSO.Apple.PrivateKey = testApplePrivateKey(t)
	cfg.App.Auth.SSO.Apple.CallbackURL = "https://api.example.com/v1/auth/sso/apple/callback"
	auth := newAuthAPIForTest(nil, cfg)

	googleRaw, err := auth.authorizationURL(ssoGoogle, "state", "verifier", "nonce")
	if err != nil {
		t.Fatal(err)
	}
	googleURL, _ := url.Parse(googleRaw)
	googleQuery := googleURL.Query()
	if googleQuery.Get("state") != "state" || googleQuery.Get("nonce") != "nonce" || googleQuery.Get("code_challenge_method") != "S256" || googleQuery.Get("code_challenge") != pkceChallenge("verifier") {
		t.Fatalf("google query=%v", googleQuery)
	}

	appleRaw, err := auth.authorizationURL(ssoApple, "state", "unused-verifier", "nonce")
	if err != nil {
		t.Fatal(err)
	}
	appleURL, _ := url.Parse(appleRaw)
	appleQuery := appleURL.Query()
	if appleQuery.Get("state") != "state" || appleQuery.Get("nonce") != "nonce" || appleQuery.Get("response_mode") != "form_post" {
		t.Fatalf("apple query=%v", appleQuery)
	}
	if appleQuery.Get("code_challenge") != "" {
		t.Fatalf("Apple flow unexpectedly assumes PKCE support: %v", appleQuery)
	}
}

func TestAppleClientSecretIsES256AndScopedToClient(t *testing.T) {
	privateKey := testApplePrivateKey(t)
	now := time.Now().UTC().Truncate(time.Second)
	raw, err := appleClientSecret("TEAM123", "com.example.web", "KEY123", privateKey, now)
	if err != nil {
		t.Fatal(err)
	}
	key, err := parseApplePrivateKey(privateKey)
	if err != nil {
		t.Fatal(err)
	}
	claims := &jwt.RegisteredClaims{}
	token, err := jwt.ParseWithClaims(raw, claims, func(token *jwt.Token) (any, error) { return &key.PublicKey, nil })
	if err != nil || !token.Valid {
		t.Fatalf("client secret invalid: %v", err)
	}
	if token.Method.Alg() != jwt.SigningMethodES256.Alg() || token.Header["kid"] != "KEY123" || claims.Issuer != "TEAM123" || claims.Subject != "com.example.web" || len(claims.Audience) != 1 || claims.Audience[0] != "https://appleid.apple.com" {
		t.Fatalf("claims=%+v header=%v", claims, token.Header)
	}
	if claims.ExpiresAt == nil || claims.ExpiresAt.Time.Sub(now) != 5*time.Minute {
		t.Fatalf("unexpected client secret expiry: %+v", claims.ExpiresAt)
	}
}

func TestOpaqueValuesAndPKCEAreURLSafeAndNonReversible(t *testing.T) {
	value, err := randomOpaque(48)
	if err != nil {
		t.Fatal(err)
	}
	if strings.ContainsAny(value, "+/=") || len(value) < 43 {
		t.Fatalf("opaque value is not base64url safe: %q", value)
	}
	if opaqueHash(value) == value || len(opaqueHash(value)) != 64 {
		t.Fatal("opaque hash did not hide the raw value")
	}
	if challenge := pkceChallenge(value); challenge == value || strings.ContainsAny(challenge, "+/=") {
		t.Fatalf("bad PKCE challenge %q", challenge)
	}
}

func testApplePrivateKey(t *testing.T) string {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	encoded, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		t.Fatal(err)
	}
	return string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: encoded}))
}
