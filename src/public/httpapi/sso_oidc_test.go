package httpapi

import (
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"math/big"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v4"
)

func TestVerifyGoogleIDTokenChecksSignatureAudienceIssuerNonceAndVerifiedEmail(t *testing.T) {
	privateKey, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	kid := "test-key"
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/jwks" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(jwkSet{Keys: []jwk{{Kty: "RSA", Kid: kid, Alg: "RS256", N: base64.RawURLEncoding.EncodeToString(privateKey.N.Bytes()), E: encodeRSAExponent(privateKey.E)}}})
	}))
	defer server.Close()

	cfg := validConfigForTest()
	applyConfigDefaults(&cfg)
	cfg.App.Auth.SSO.Google.ClientID = "google-client"
	cfg.App.Auth.SSO.Google.JWKSURL = server.URL + "/jwks"
	auth := newAuthAPIForTest(nil, cfg)

	now := time.Now().UTC()
	claims := jwt.MapClaims{
		"iss": "https://accounts.google.com", "aud": "google-client", "sub": "google-subject",
		"nonce": "nonce-123", "email": "Learner@Example.com", "email_verified": true,
		"name": "Google Learner", "iat": now.Unix(), "exp": now.Add(5 * time.Minute).Unix(),
	}
	raw := signedRS256Token(t, privateKey, kid, claims)
	identity, err := auth.verifyProviderIDToken(t.Context(), ssoGoogle, raw, "nonce-123")
	if err != nil {
		t.Fatal(err)
	}
	if identity.Subject != "google-subject" || identity.Email != "learner@example.com" || !identity.EmailVerified || identity.DisplayName != "Google Learner" {
		t.Fatalf("identity=%+v", identity)
	}
	if _, err := auth.verifyProviderIDToken(t.Context(), ssoGoogle, raw, "wrong-nonce"); err == nil {
		t.Fatal("wrong nonce was accepted")
	}
	claims["aud"] = "other-client"
	if _, err := auth.verifyProviderIDToken(t.Context(), ssoGoogle, signedRS256Token(t, privateKey, kid, claims), "nonce-123"); err == nil {
		t.Fatal("wrong audience was accepted")
	}
}

func TestAppleVerifiedEmailStringClaimIsAccepted(t *testing.T) {
	privateKey, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	kid := "apple-test-key"
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(jwkSet{Keys: []jwk{{Kty: "RSA", Kid: kid, Alg: "RS256", N: base64.RawURLEncoding.EncodeToString(privateKey.N.Bytes()), E: encodeRSAExponent(privateKey.E)}}})
	}))
	defer server.Close()
	cfg := validConfigForTest()
	applyConfigDefaults(&cfg)
	cfg.App.Auth.SSO.Apple.ClientID = "com.example.web"
	cfg.App.Auth.SSO.Apple.JWKSURL = server.URL
	auth := newAuthAPIForTest(nil, cfg)
	now := time.Now().UTC()
	raw := signedRS256Token(t, privateKey, kid, jwt.MapClaims{
		"iss": "https://appleid.apple.com", "aud": "com.example.web", "sub": "apple-subject",
		"nonce": "apple-nonce", "email": "relay@example.com", "email_verified": "true",
		"auth_time": now.Add(-time.Minute).Unix(), "iat": now.Unix(), "exp": now.Add(5 * time.Minute).Unix(),
	})
	identity, err := auth.verifyProviderIDToken(t.Context(), ssoApple, raw, "apple-nonce")
	if err != nil {
		t.Fatal(err)
	}
	if !identity.EmailVerified || identity.Subject != "apple-subject" || identity.AuthTime.IsZero() {
		t.Fatalf("identity=%+v", identity)
	}
}

func signedRS256Token(t *testing.T, key *rsa.PrivateKey, kid string, claims jwt.MapClaims) string {
	t.Helper()
	token := jwt.NewWithClaims(jwt.SigningMethodRS256, claims)
	token.Header["kid"] = kid
	raw, err := token.SignedString(key)
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

func encodeRSAExponent(exponent int) string {
	value := big.NewInt(int64(exponent)).Bytes()
	return base64.RawURLEncoding.EncodeToString(value)
}
