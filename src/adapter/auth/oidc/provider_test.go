package oidc

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"math/big"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v4"
)

func TestAuthorizationURLsUseProviderSpecificReplayProtection(t *testing.T) {
	google := NewGoogle(GoogleConfig{
		ClientID: "google-client", ClientSecret: strings.Repeat("g", 24),
		CallbackURL:      "https://api.example.com/v1/auth/sso/google/callback",
		AuthorizationURL: "https://accounts.google.com/o/oauth2/v2/auth",
	}, nil)
	googleRaw, err := google.AuthorizationURL("state", "verifier", "nonce")
	if err != nil {
		t.Fatal(err)
	}
	googleURL, _ := url.Parse(googleRaw)
	googleQuery := googleURL.Query()
	if googleQuery.Get("state") != "state" || googleQuery.Get("nonce") != "nonce" || googleQuery.Get("code_challenge_method") != "S256" || googleQuery.Get("code_challenge") != pkceChallenge("verifier") {
		t.Fatalf("google query=%v", googleQuery)
	}

	apple := NewApple(AppleConfig{
		ClientID: "com.example.web", TeamID: "TEAMID", KeyID: "KEYID", PrivateKey: testApplePrivateKey(t),
		CallbackURL:      "https://api.example.com/v1/auth/sso/apple/callback",
		AuthorizationURL: "https://appleid.apple.com/auth/authorize",
	}, nil)
	appleRaw, err := apple.AuthorizationURL("state", "unused-verifier", "nonce")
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

func TestGoogleAuthenticateExchangesCodeAndVerifiesIdentity(t *testing.T) {
	privateKey, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	kid := "exchange-key"
	clientSecret := strings.Repeat("s", 24)
	now := time.Now().UTC()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/token":
			if err := r.ParseForm(); err != nil {
				t.Fatal(err)
			}
			if r.Form.Get("code") != "provider-code" || r.Form.Get("code_verifier") != "verifier" || r.Form.Get("client_secret") != clientSecret {
				t.Errorf("unexpected token form: %v", r.Form)
			}
			raw := signedRS256Token(t, privateKey, kid, jwt.MapClaims{
				"iss": "https://accounts.google.com", "aud": "google-client", "sub": "subject",
				"nonce": "nonce", "email": "learner@gmail.com", "email_verified": true,
				"iat": now.Add(10 * time.Second).Unix(), "exp": now.Add(5 * time.Minute).Unix(),
			})
			_ = json.NewEncoder(w).Encode(map[string]any{"id_token": raw})
		case "/jwks":
			_ = json.NewEncoder(w).Encode(jwkSet{Keys: []jwk{{Kty: "RSA", Kid: kid, Alg: "RS256", N: base64.RawURLEncoding.EncodeToString(privateKey.N.Bytes()), E: encodeRSAExponent(privateKey.E)}}})
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()
	provider := NewGoogle(GoogleConfig{
		ClientID: "google-client", ClientSecret: clientSecret, CallbackURL: "https://api.example.com/callback",
		TokenURL: server.URL + "/token", JWKSURL: server.URL + "/jwks",
	}, server.Client())
	identity, err := provider.Authenticate(t.Context(), "provider-code", "verifier", "nonce")
	if err != nil {
		t.Fatal(err)
	}
	if identity.Provider != "google" || identity.Subject != "subject" || identity.Email != "learner@gmail.com" || !identity.EmailVerified {
		t.Fatalf("identity=%+v", identity)
	}
}

func TestVerifyGoogleIDTokenChecksSignatureAudienceIssuerNonceAndVerifiedEmail(t *testing.T) {
	privateKey, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	kid := "test-key"
	server := jwksTestServer(t, privateKey, kid)
	defer server.Close()
	provider := NewGoogle(GoogleConfig{ClientID: "google-client", JWKSURL: server.URL}, server.Client())
	now := time.Now().UTC()
	claims := jwt.MapClaims{
		"iss": "https://accounts.google.com", "aud": "google-client", "sub": "google-subject",
		"nonce": "nonce-123", "email": "Learner@Example.com", "email_verified": true,
		"name": "Google Learner", "hd": "example.com", "iat": now.Unix(), "exp": now.Add(5 * time.Minute).Unix(),
	}
	raw := signedRS256Token(t, privateKey, kid, claims)
	identity, err := provider.verifyIDToken(t.Context(), raw, "nonce-123")
	if err != nil {
		t.Fatal(err)
	}
	if identity.Subject != "google-subject" || identity.Email != "learner@example.com" || !identity.EmailVerified || identity.DisplayName != "Google Learner" {
		t.Fatalf("identity=%+v", identity)
	}
	delete(claims, "hd")
	external, err := provider.verifyIDToken(t.Context(), signedRS256Token(t, privateKey, kid, claims), "nonce-123")
	if err != nil || external.EmailVerified || external.Subject != identity.Subject {
		t.Fatalf("external Google email treated as authoritative: %+v err=%v", external, err)
	}
	if _, err := provider.verifyIDToken(t.Context(), raw, "wrong-nonce"); err == nil {
		t.Fatal("wrong nonce was accepted")
	}
	claims["aud"] = "other-client"
	if _, err := provider.verifyIDToken(t.Context(), signedRS256Token(t, privateKey, kid, claims), "nonce-123"); err == nil {
		t.Fatal("wrong audience was accepted")
	}
	claims["aud"] = "google-client"
	if _, err := provider.verifyIDToken(t.Context(), signedRS256Token(t, privateKey, "missing-key", claims), "nonce-123"); err != errJWKNotFound {
		t.Fatalf("missing signing key error = %v", err)
	}
	claims["iat"] = now.Add(time.Minute).Unix()
	if _, err := provider.verifyIDToken(t.Context(), signedRS256Token(t, privateKey, kid, claims), "nonce-123"); err == nil || err.Error() != "identity token issued in the future" {
		t.Fatalf("future issued-at error = %v", err)
	}
	claims["iat"] = now.Add(10 * time.Second).Unix()
	claims["nbf"] = now.Add(10 * time.Second).Unix()
	if _, err := provider.verifyIDToken(t.Context(), signedRS256Token(t, privateKey, kid, claims), "nonce-123"); err == nil {
		t.Fatal("token with a future not-before time was accepted")
	}
	delete(claims, "nbf")
	claims["iat"] = now.Add(-2 * time.Minute).Unix()
	claims["exp"] = now.Add(-time.Minute).Unix()
	if _, err := provider.verifyIDToken(t.Context(), signedRS256Token(t, privateKey, kid, claims), "nonce-123"); err == nil || err.Error() != "identity token expired" {
		t.Fatalf("expired token error = %v", err)
	}
}

func TestAppleVerifiedEmailStringClaimIsAccepted(t *testing.T) {
	privateKey, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	kid := "apple-test-key"
	server := jwksTestServer(t, privateKey, kid)
	defer server.Close()
	provider := NewApple(AppleConfig{ClientID: "com.example.web", JWKSURL: server.URL}, server.Client())
	now := time.Now().UTC()
	raw := signedRS256Token(t, privateKey, kid, jwt.MapClaims{
		"iss": "https://appleid.apple.com", "aud": "com.example.web", "sub": "apple-subject",
		"nonce": "apple-nonce", "email": "relay@example.com", "email_verified": "true",
		"auth_time": now.Add(-time.Minute).Unix(), "iat": now.Unix(), "exp": now.Add(5 * time.Minute).Unix(),
	})
	identity, err := provider.verifyIDToken(t.Context(), raw, "apple-nonce")
	if err != nil {
		t.Fatal(err)
	}
	if !identity.EmailVerified || identity.Subject != "apple-subject" || identity.AuthTime.IsZero() {
		t.Fatalf("identity=%+v", identity)
	}
}

func jwksTestServer(t *testing.T, privateKey *rsa.PrivateKey, kid string) *httptest.Server {
	t.Helper()
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(jwkSet{Keys: []jwk{{Kty: "RSA", Kid: kid, Alg: "RS256", N: base64.RawURLEncoding.EncodeToString(privateKey.N.Bytes()), E: encodeRSAExponent(privateKey.E)}}})
	}))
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
	return base64.RawURLEncoding.EncodeToString(big.NewInt(int64(exponent)).Bytes())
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
