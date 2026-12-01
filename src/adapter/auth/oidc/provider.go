package oidc

import (
	"context"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"math/big"
	"net/http"
	"net/mail"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v4"
	"vade.dev/core/auth/model"
	authprovider "vade.dev/core/auth/provider"
)

type GoogleConfig struct {
	ClientID         string
	ClientSecret     string
	CallbackURL      string
	AuthorizationURL string
	TokenURL         string
	JWKSURL          string
}

type AppleConfig struct {
	ClientID         string
	TeamID           string
	KeyID            string
	PrivateKey       string
	CallbackURL      string
	AuthorizationURL string
	TokenURL         string
	JWKSURL          string
}

type Provider struct {
	name             string
	clientID         string
	clientSecret     string
	teamID           string
	keyID            string
	privateKey       string
	callbackURL      string
	authorizationURL string
	tokenURL         string
	jwksURL          string
	issuers          map[string]bool
	httpClient       *http.Client
}

type providerTokenResponse struct {
	IDToken string `json:"id_token"`
	Error   string `json:"error"`
}

var (
	errJWKNotFound = errors.New("matching JWK not found")
	errJWKFetch    = errors.New("could not fetch signing keys")
	errJWKResponse = errors.New("invalid signing key response")
)

type jwkSet struct {
	Keys []jwk `json:"keys"`
}

type jwk struct {
	Kty string `json:"kty"`
	Kid string `json:"kid"`
	Alg string `json:"alg"`
	N   string `json:"n"`
	E   string `json:"e"`
}

func NewGoogle(cfg GoogleConfig, client *http.Client) *Provider {
	return &Provider{
		name: authprovider.Google, clientID: cfg.ClientID, clientSecret: cfg.ClientSecret,
		callbackURL: cfg.CallbackURL, authorizationURL: cfg.AuthorizationURL, tokenURL: cfg.TokenURL, jwksURL: cfg.JWKSURL,
		issuers:    map[string]bool{"https://accounts.google.com": true, "accounts.google.com": true},
		httpClient: normalizeHTTPClient(client),
	}
}

func NewApple(cfg AppleConfig, client *http.Client) *Provider {
	return &Provider{
		name: authprovider.Apple, clientID: cfg.ClientID, teamID: cfg.TeamID, keyID: cfg.KeyID, privateKey: cfg.PrivateKey,
		callbackURL: cfg.CallbackURL, authorizationURL: cfg.AuthorizationURL, tokenURL: cfg.TokenURL, jwksURL: cfg.JWKSURL,
		issuers:    map[string]bool{"https://appleid.apple.com": true},
		httpClient: normalizeHTTPClient(client),
	}
}

func normalizeHTTPClient(client *http.Client) *http.Client {
	if client != nil {
		return client
	}
	return &http.Client{Timeout: 10 * time.Second}
}

func (p *Provider) AuthorizationURL(state, verifier, nonce string) (string, error) {
	values := url.Values{}
	values.Set("client_id", p.clientID)
	values.Set("response_type", "code")
	values.Set("state", state)
	values.Set("nonce", nonce)
	values.Set("redirect_uri", p.callbackURL)
	switch p.name {
	case authprovider.Google:
		values.Set("scope", "openid email profile")
		values.Set("code_challenge", pkceChallenge(verifier))
		values.Set("code_challenge_method", "S256")
	case authprovider.Apple:
		values.Set("scope", "name email")
		values.Set("response_mode", "form_post")
	default:
		return "", errors.New("unsupported provider")
	}
	u, err := url.Parse(p.authorizationURL)
	if err != nil {
		return "", err
	}
	u.RawQuery = values.Encode()
	return u.String(), nil
}

func (p *Provider) Authenticate(ctx context.Context, code, verifier, nonce string) (model.ProviderIdentity, error) {
	idToken, err := p.exchangeCode(ctx, code, verifier)
	if err != nil {
		slog.Warn("oidc_authentication_failed", "provider", p.name, "stage", "token_exchange")
		return model.ProviderIdentity{}, err
	}
	identity, err := p.verifyIDToken(ctx, idToken, nonce)
	if err != nil {
		slog.Warn("oidc_authentication_failed", "provider", p.name, "stage", "identity_verification", "reason", err.Error())
	}
	return identity, err
}

func (p *Provider) exchangeCode(ctx context.Context, code, verifier string) (string, error) {
	form := url.Values{"grant_type": {"authorization_code"}, "code": {code}}
	form.Set("client_id", p.clientID)
	form.Set("redirect_uri", p.callbackURL)
	switch p.name {
	case authprovider.Google:
		form.Set("client_secret", p.clientSecret)
		form.Set("code_verifier", verifier)
	case authprovider.Apple:
		secret, err := appleClientSecret(p.teamID, p.clientID, p.keyID, p.privateKey, time.Now().UTC())
		if err != nil {
			return "", err
		}
		form.Set("client_secret", secret)
	default:
		return "", errors.New("unsupported provider")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, p.tokenURL, strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")
	response, err := p.httpClient.Do(req)
	if err != nil {
		return "", err
	}
	defer response.Body.Close()
	var payload providerTokenResponse
	if err := json.NewDecoder(io.LimitReader(response.Body, 1<<20)).Decode(&payload); err != nil {
		return "", err
	}
	if response.StatusCode < 200 || response.StatusCode >= 300 || payload.Error != "" || strings.TrimSpace(payload.IDToken) == "" {
		reason := "unknown"
		switch payload.Error {
		case "invalid_client", "invalid_grant", "invalid_request", "unauthorized_client", "redirect_uri_mismatch", "deleted_client":
			reason = payload.Error
		}
		slog.Warn("oidc_token_rejected", "provider", p.name, "status", response.StatusCode, "reason", reason)
		return "", errors.New("provider token exchange failed")
	}
	return payload.IDToken, nil
}

const googleIssuedAtLeeway = 30 * time.Second

type googleIDTokenClaims jwt.MapClaims

func (c googleIDTokenClaims) Valid() error {
	claims := jwt.MapClaims(c)
	err := claims.Valid()
	var validation *jwt.ValidationError
	// Accept only small issuer clock differences on iat. Preserve expiration and nbf validation.
	if errors.As(err, &validation) && validation.Errors == jwt.ValidationErrorIssuedAt &&
		claims.VerifyIssuedAt(jwt.TimeFunc().Add(googleIssuedAtLeeway).Unix(), true) {
		return nil
	}
	return err
}

func (p *Provider) verifyIDToken(ctx context.Context, raw, nonce string) (model.ProviderIdentity, error) {
	parser := jwt.NewParser(jwt.WithValidMethods([]string{jwt.SigningMethodRS256.Alg()}))
	claims := jwt.MapClaims{}
	var validationClaims jwt.Claims = claims
	if p.name == authprovider.Google {
		googleClaims := googleIDTokenClaims(claims)
		validationClaims = &googleClaims
	}
	token, err := parser.ParseWithClaims(raw, validationClaims, func(token *jwt.Token) (any, error) {
		kid, _ := token.Header["kid"].(string)
		if strings.TrimSpace(kid) == "" {
			return nil, errors.New("missing key id")
		}
		return p.fetchRSAJWK(ctx, kid)
	})
	if err != nil || !token.Valid {
		switch {
		case errors.Is(err, errJWKNotFound), errors.Is(err, errJWKFetch), errors.Is(err, errJWKResponse):
			return model.ProviderIdentity{}, errors.Unwrap(err)
		case errors.Is(err, jwt.ErrTokenUsedBeforeIssued):
			return model.ProviderIdentity{}, errors.New("identity token issued in the future")
		case errors.Is(err, jwt.ErrTokenNotValidYet):
			return model.ProviderIdentity{}, errors.New("identity token not yet valid")
		case errors.Is(err, jwt.ErrTokenExpired):
			return model.ProviderIdentity{}, errors.New("identity token expired")
		case errors.Is(err, jwt.ErrTokenSignatureInvalid):
			return model.ProviderIdentity{}, errors.New("identity token signature invalid")
		default:
			return model.ProviderIdentity{}, errors.New("invalid identity token")
		}
	}
	now := time.Now().UTC().Unix()
	if !claims.VerifyExpiresAt(now, true) || !claims.VerifyAudience(p.clientID, true) {
		return model.ProviderIdentity{}, errors.New("invalid identity audience or expiry")
	}
	issuer, _ := claims["iss"].(string)
	if !p.issuers[issuer] {
		return model.ProviderIdentity{}, errors.New("invalid identity issuer")
	}
	claimNonce, _ := claims["nonce"].(string)
	if !constantStringEqual(claimNonce, nonce) {
		return model.ProviderIdentity{}, errors.New("invalid identity nonce")
	}
	subject, _ := claims["sub"].(string)
	if subject = strings.TrimSpace(subject); subject == "" || len(subject) > 255 {
		return model.ProviderIdentity{}, errors.New("invalid identity subject")
	}
	email, _ := claims["email"].(string)
	email = strings.ToLower(strings.TrimSpace(email))
	if email != "" && !validProviderEmail(email) {
		return model.ProviderIdentity{}, errors.New("invalid provider email")
	}
	displayName, _ := claims["name"].(string)
	displayName = safeDisplayName(displayName, email)
	emailVerified := truthyClaim(claims["email_verified"])
	if p.name == authprovider.Google {
		// Google does not continuously verify ownership of third-party email.
		hostedDomain, _ := claims["hd"].(string)
		emailVerified = emailVerified && (strings.HasSuffix(email, "@gmail.com") || strings.TrimSpace(hostedDomain) != "")
	}
	identity := model.ProviderIdentity{
		Provider: p.name, Subject: subject, Email: email,
		EmailVerified: emailVerified, DisplayName: displayName,
		AuthTime: time.Now().UTC(),
	}
	if authTime, ok := numericDateClaim(claims["auth_time"]); ok {
		identity.AuthTime = authTime
	}
	return identity, nil
}

func (p *Provider) fetchRSAJWK(ctx context.Context, kid string) (*rsa.PublicKey, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, p.jwksURL, nil)
	if err != nil {
		return nil, errJWKFetch
	}
	response, err := p.httpClient.Do(req)
	if err != nil {
		return nil, errJWKFetch
	}
	defer response.Body.Close()
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return nil, errJWKFetch
	}
	var set jwkSet
	if err := json.NewDecoder(io.LimitReader(response.Body, 1<<20)).Decode(&set); err != nil {
		return nil, errJWKResponse
	}
	for _, key := range set.Keys {
		if key.Kid != kid || key.Kty != "RSA" || (key.Alg != "" && key.Alg != "RS256") {
			continue
		}
		modulusBytes, err := base64.RawURLEncoding.DecodeString(key.N)
		if err != nil {
			return nil, errJWKResponse
		}
		exponentBytes, err := base64.RawURLEncoding.DecodeString(key.E)
		if err != nil || len(exponentBytes) == 0 || len(exponentBytes) > 4 {
			return nil, errJWKResponse
		}
		exponent := 0
		for _, value := range exponentBytes {
			exponent = exponent<<8 | int(value)
		}
		if exponent < 3 {
			return nil, errJWKResponse
		}
		return &rsa.PublicKey{N: new(big.Int).SetBytes(modulusBytes), E: exponent}, nil
	}
	return nil, errJWKNotFound
}

func validProviderEmail(value string) bool {
	value = strings.TrimSpace(value)
	if value == "" || len(value) > 320 {
		return false
	}
	parsed, err := mail.ParseAddress(value)
	return err == nil && strings.EqualFold(parsed.Address, value)
}

func safeDisplayName(name, email string) string {
	name = strings.TrimSpace(strings.Join(strings.Fields(name), " "))
	if name == "" {
		if at := strings.IndexByte(email, '@'); at > 0 {
			name = email[:at]
		}
	}
	if name == "" {
		name = "Vade learner"
	}
	if len(name) > 256 {
		name = name[:256]
	}
	return name
}

func truthyClaim(value any) bool {
	switch typed := value.(type) {
	case bool:
		return typed
	case string:
		parsed, _ := strconv.ParseBool(typed)
		return parsed
	default:
		return false
	}
}

func numericDateClaim(value any) (time.Time, bool) {
	var seconds int64
	switch typed := value.(type) {
	case float64:
		seconds = int64(typed)
	case json.Number:
		parsed, err := typed.Int64()
		if err != nil {
			return time.Time{}, false
		}
		seconds = parsed
	default:
		return time.Time{}, false
	}
	if seconds <= 0 {
		return time.Time{}, false
	}
	return time.Unix(seconds, 0).UTC(), true
}

func constantStringEqual(left, right string) bool {
	if len(left) != len(right) {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(left), []byte(right)) == 1
}

func pkceChallenge(verifier string) string {
	sum := sha256Sum(verifier)
	return base64.RawURLEncoding.EncodeToString(sum)
}

func sha256Sum(value string) []byte {
	// Kept small and local so callers never need provider-specific PKCE details.
	sum := sha256.Sum256([]byte(value))
	return sum[:]
}

var _ authprovider.IdentityProvider = (*Provider)(nil)
