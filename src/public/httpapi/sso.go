package httpapi

import (
	"context"
	"crypto/ecdsa"
	cryptorand "crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/subtle"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"net/mail"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v4"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

const (
	ssoGoogle = "google"
	ssoApple  = "apple"
)

var (
	errSSOInvalidAttempt      = errors.New("invalid SSO attempt")
	errSSOVerifiedEmailNeeded = errors.New("verified provider email is required")
	errSSOLinkConflict        = errors.New("provider identity is linked elsewhere")
	extensionRedirectHost     = regexp.MustCompile(`^[a-p]{32}\.chromiumapp\.org$`)
)

type ssoStartRequest struct {
	RedirectURI string `json:"redirect_uri" binding:"required,max=2048"`
}

type ssoExchangeRequest struct {
	Code       string `json:"code" binding:"required,max=1024"`
	IDFA       string `json:"idfa" binding:"omitempty,max=256"`
	ClientType string `json:"client_type" binding:"omitempty,max=40"`
}

type oauthAttempt struct {
	ID                uuid.UUID
	Provider          string
	CodeVerifier      string
	Nonce             string
	ClientRedirectURI string
	ExpiresAt         time.Time
	UsedAt            *time.Time
}

type providerIdentity struct {
	Provider      string
	Subject       string
	Email         string
	EmailVerified bool
	DisplayName   string
	AuthTime      time.Time
}

type providerTokenResponse struct {
	IDToken     string `json:"id_token"`
	AccessToken string `json:"access_token"`
	TokenType   string `json:"token_type"`
	ExpiresIn   int    `json:"expires_in"`
	Error       string `json:"error"`
}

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

func (a *authAPI) ssoProviders(c *gin.Context) {
	writeOK(c, gin.H{"google": a.cfg.GoogleSSOEnabled(), "apple": a.cfg.AppleSSOEnabled()})
}

func (a *authAPI) ssoStart(c *gin.Context) {
	provider := strings.ToLower(strings.TrimSpace(c.Param("provider")))
	if !a.ssoProviderEnabled(provider) {
		writeError(c, http.StatusNotFound, "SSO provider is not available")
		return
	}
	var req ssoStartRequest
	if err := c.ShouldBindJSON(&req); err != nil || a.validateClientRedirectURI(req.RedirectURI) != nil {
		writeError(c, http.StatusBadRequest, "Invalid SSO redirect")
		return
	}
	state, err := randomOpaque(32)
	if err != nil {
		writeError(c, 500, "Could not start SSO")
		return
	}
	verifier, err := randomOpaque(48)
	if err != nil {
		writeError(c, 500, "Could not start SSO")
		return
	}
	nonce, err := randomOpaque(32)
	if err != nil {
		writeError(c, 500, "Could not start SSO")
		return
	}

	now := time.Now().UTC()
	expiresAt := now.Add(time.Duration(a.cfg.App.Auth.SSO.AttemptTTLMinutes) * time.Minute)
	_ = a.db.WithContext(c).Exec(`DELETE FROM auth.oauth_attempts WHERE expires_at < ?`, now.Add(-time.Hour)).Error
	_ = a.db.WithContext(c).Exec(`DELETE FROM auth.sso_exchange_codes WHERE expires_at < ?`, now.Add(-time.Hour)).Error
	if err := a.db.WithContext(c).Exec(`
		INSERT INTO auth.oauth_attempts(provider,state_hash,code_verifier,nonce,client_redirect_uri,created_at,expires_at)
		VALUES (?,?,?,?,?,?,?)`, provider, opaqueHash(state), verifier, nonce, req.RedirectURI, now, expiresAt).Error; err != nil {
		writeError(c, 500, "Could not start SSO")
		return
	}
	authorizationURL, err := a.authorizationURL(provider, state, verifier, nonce)
	if err != nil {
		writeError(c, 500, "Could not start SSO")
		return
	}
	writeOK(c, gin.H{"authorization_url": authorizationURL})
}

func (a *authAPI) googleSSOCallback(c *gin.Context) { a.ssoCallback(c, ssoGoogle) }
func (a *authAPI) appleSSOCallback(c *gin.Context)  { a.ssoCallback(c, ssoApple) }

func (a *authAPI) ssoCallback(c *gin.Context, provider string) {
	state := requestFormOrQuery(c, "state")
	attempt, err := a.consumeOAuthAttempt(c, provider, state)
	if err != nil {
		writeError(c, http.StatusBadRequest, "Invalid or expired SSO attempt")
		return
	}
	if providerError := requestFormOrQuery(c, "error"); providerError != "" {
		a.redirectSSOResult(c, attempt.ClientRedirectURI, "", "authorization_cancelled")
		return
	}
	code := requestFormOrQuery(c, "code")
	if strings.TrimSpace(code) == "" {
		a.redirectSSOResult(c, attempt.ClientRedirectURI, "", "authentication_failed")
		return
	}

	idToken, err := a.exchangeProviderCode(c, provider, code, attempt.CodeVerifier)
	if err != nil {
		a.redirectSSOResult(c, attempt.ClientRedirectURI, "", "authentication_failed")
		return
	}
	identity, err := a.verifyProviderIDToken(c, provider, idToken, attempt.Nonce)
	if err != nil {
		a.redirectSSOResult(c, attempt.ClientRedirectURI, "", "authentication_failed")
		return
	}
	user, err := a.findOrLinkSSOIdentity(c, identity)
	if err != nil {
		a.redirectSSOResult(c, attempt.ClientRedirectURI, "", "account_link_failed")
		return
	}
	exchangeCode, err := a.createSSOExchangeCode(c, user.ID, provider)
	if err != nil {
		a.redirectSSOResult(c, attempt.ClientRedirectURI, "", "authentication_failed")
		return
	}
	a.redirectSSOResult(c, attempt.ClientRedirectURI, exchangeCode, "")
}

func (a *authAPI) ssoExchange(c *gin.Context) {
	var req ssoExchangeRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		writeError(c, http.StatusBadRequest, "Invalid SSO exchange")
		return
	}
	user, err := a.consumeSSOExchangeCode(c, strings.TrimSpace(req.Code))
	if err != nil {
		writeError(c, http.StatusUnauthorized, "Invalid or expired SSO exchange")
		return
	}
	payload, err := a.createSession(c, user, req.IDFA, req.ClientType)
	if err != nil {
		writeError(c, 500, "Could not create session")
		return
	}
	writeOK(c, payload)
}

func (a *authAPI) ssoProviderEnabled(provider string) bool {
	switch provider {
	case ssoGoogle:
		return a.cfg.GoogleSSOEnabled()
	case ssoApple:
		return a.cfg.AppleSSOEnabled()
	default:
		return false
	}
}

func (a *authAPI) authorizationURL(provider, state, verifier, nonce string) (string, error) {
	var raw, clientID, callback string
	values := url.Values{}
	values.Set("client_id", "")
	values.Set("response_type", "code")
	values.Set("state", state)
	values.Set("nonce", nonce)
	switch provider {
	case ssoGoogle:
		g := a.cfg.App.Auth.SSO.Google
		raw, clientID, callback = g.AuthorizationURL, g.ClientID, g.CallbackURL
		values.Set("scope", "openid email profile")
		values.Set("code_challenge", pkceChallenge(verifier))
		values.Set("code_challenge_method", "S256")
	case ssoApple:
		ap := a.cfg.App.Auth.SSO.Apple
		raw, clientID, callback = ap.AuthorizationURL, ap.ClientID, ap.CallbackURL
		values.Set("scope", "name email")
		values.Set("response_mode", "form_post")
	default:
		return "", errors.New("unsupported provider")
	}
	values.Set("client_id", clientID)
	values.Set("redirect_uri", callback)
	u, err := url.Parse(raw)
	if err != nil {
		return "", err
	}
	u.RawQuery = values.Encode()
	return u.String(), nil
}

func (a *authAPI) consumeOAuthAttempt(ctx context.Context, provider, state string) (oauthAttempt, error) {
	var attempt oauthAttempt
	if strings.TrimSpace(state) == "" {
		return attempt, errSSOInvalidAttempt
	}
	now := time.Now().UTC()
	err := a.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		result := tx.Raw(`
			SELECT id,provider,code_verifier,nonce,client_redirect_uri,expires_at,used_at
			FROM auth.oauth_attempts
			WHERE state_hash=? AND provider=?
			FOR UPDATE`, opaqueHash(state), provider).Scan(&attempt)
		if result.Error != nil || result.RowsAffected == 0 || attempt.UsedAt != nil || !now.Before(attempt.ExpiresAt) {
			return errSSOInvalidAttempt
		}
		return tx.Exec(`UPDATE auth.oauth_attempts SET used_at=? WHERE id=?`, now, attempt.ID).Error
	})
	return attempt, err
}

func (a *authAPI) exchangeProviderCode(ctx context.Context, provider, code, verifier string) (string, error) {
	form := url.Values{"grant_type": {"authorization_code"}, "code": {code}}
	var endpoint string
	switch provider {
	case ssoGoogle:
		g := a.cfg.App.Auth.SSO.Google
		endpoint = g.TokenURL
		form.Set("client_id", g.ClientID)
		form.Set("client_secret", g.ClientSecret)
		form.Set("redirect_uri", g.CallbackURL)
		form.Set("code_verifier", verifier)
	case ssoApple:
		ap := a.cfg.App.Auth.SSO.Apple
		endpoint = ap.TokenURL
		secret, err := appleClientSecret(ap.TeamID, ap.ClientID, ap.KeyID, ap.PrivateKey, time.Now().UTC())
		if err != nil {
			return "", err
		}
		form.Set("client_id", ap.ClientID)
		form.Set("client_secret", secret)
		form.Set("redirect_uri", ap.CallbackURL)
	default:
		return "", errors.New("unsupported provider")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")
	response, err := a.httpClient.Do(req)
	if err != nil {
		return "", err
	}
	defer response.Body.Close()
	var payload providerTokenResponse
	if err := json.NewDecoder(io.LimitReader(response.Body, 1<<20)).Decode(&payload); err != nil {
		return "", err
	}
	if response.StatusCode < 200 || response.StatusCode >= 300 || payload.Error != "" || strings.TrimSpace(payload.IDToken) == "" {
		return "", errors.New("provider token exchange failed")
	}
	return payload.IDToken, nil
}

func (a *authAPI) verifyProviderIDToken(ctx context.Context, provider, raw, nonce string) (providerIdentity, error) {
	var identity providerIdentity
	var clientID, jwksURL string
	issuers := map[string]bool{}
	switch provider {
	case ssoGoogle:
		clientID = a.cfg.App.Auth.SSO.Google.ClientID
		jwksURL = a.cfg.App.Auth.SSO.Google.JWKSURL
		issuers["https://accounts.google.com"] = true
		issuers["accounts.google.com"] = true
	case ssoApple:
		clientID = a.cfg.App.Auth.SSO.Apple.ClientID
		jwksURL = a.cfg.App.Auth.SSO.Apple.JWKSURL
		issuers["https://appleid.apple.com"] = true
	default:
		return identity, errors.New("unsupported provider")
	}
	parser := jwt.Parser{ValidMethods: []string{jwt.SigningMethodRS256.Alg()}}
	token, err := parser.Parse(raw, func(token *jwt.Token) (any, error) {
		kid, _ := token.Header["kid"].(string)
		if strings.TrimSpace(kid) == "" {
			return nil, errors.New("missing key id")
		}
		return a.fetchRSAJWK(ctx, jwksURL, kid)
	})
	if err != nil || !token.Valid {
		return identity, errors.New("invalid identity token")
	}
	claims, ok := token.Claims.(jwt.MapClaims)
	if !ok {
		return identity, errors.New("invalid identity claims")
	}
	now := time.Now().UTC().Unix()
	if !claims.VerifyExpiresAt(now, true) || !claims.VerifyAudience(clientID, true) {
		return identity, errors.New("invalid identity audience or expiry")
	}
	issuer, _ := claims["iss"].(string)
	if !issuers[issuer] {
		return identity, errors.New("invalid identity issuer")
	}
	claimNonce, _ := claims["nonce"].(string)
	if !constantStringEqual(claimNonce, nonce) {
		return identity, errors.New("invalid identity nonce")
	}
	subject, _ := claims["sub"].(string)
	if subject = strings.TrimSpace(subject); subject == "" || len(subject) > 255 {
		return identity, errors.New("invalid identity subject")
	}
	email, _ := claims["email"].(string)
	email = strings.ToLower(strings.TrimSpace(email))
	if email != "" && !validProviderEmail(email) {
		return identity, errors.New("invalid provider email")
	}
	displayName, _ := claims["name"].(string)
	displayName = safeDisplayName(displayName, email)
	identity = providerIdentity{
		Provider: provider, Subject: subject, Email: email,
		EmailVerified: truthyClaim(claims["email_verified"]), DisplayName: displayName,
		AuthTime: time.Now().UTC(),
	}
	if authTime, ok := numericDateClaim(claims["auth_time"]); ok {
		identity.AuthTime = authTime
	}
	return identity, nil
}

func (a *authAPI) fetchRSAJWK(ctx context.Context, endpoint, kid string) (*rsa.PublicKey, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	response, err := a.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return nil, errors.New("JWKS fetch failed")
	}
	var set jwkSet
	if err := json.NewDecoder(io.LimitReader(response.Body, 1<<20)).Decode(&set); err != nil {
		return nil, err
	}
	for _, key := range set.Keys {
		if key.Kid != kid || key.Kty != "RSA" || (key.Alg != "" && key.Alg != "RS256") {
			continue
		}
		modulusBytes, err := base64.RawURLEncoding.DecodeString(key.N)
		if err != nil {
			return nil, err
		}
		exponentBytes, err := base64.RawURLEncoding.DecodeString(key.E)
		if err != nil || len(exponentBytes) == 0 || len(exponentBytes) > 4 {
			return nil, errors.New("invalid RSA exponent")
		}
		exponent := 0
		for _, value := range exponentBytes {
			exponent = exponent<<8 | int(value)
		}
		if exponent < 3 {
			return nil, errors.New("invalid RSA exponent")
		}
		return &rsa.PublicKey{N: new(big.Int).SetBytes(modulusBytes), E: exponent}, nil
	}
	return nil, errors.New("matching JWK not found")
}

func (a *authAPI) findOrLinkSSOIdentity(ctx context.Context, identity providerIdentity) (authUser, error) {
	var user authUser
	err := a.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		found, err := loadUserByProviderSubject(tx, identity.Provider, identity.Subject, &user)
		if err != nil {
			return err
		}
		if found {
			return nil
		}
		if !identity.EmailVerified || !validProviderEmail(identity.Email) {
			return errSSOVerifiedEmailNeeded
		}

		var existing struct {
			EmailID     uuid.UUID
			ID          uuid.UUID
			Email       string
			DisplayName string
			Active      bool
		}
		result := tx.Raw(`
			SELECT e.id AS email_id,u.id,e.address AS email,u.display_name,u.active
			FROM auth.email e JOIN auth.users u ON u.id=e.user_id
			WHERE lower(e.address)=lower(?) AND e.deleted=false
			LIMIT 1 FOR UPDATE OF e,u`, identity.Email).Scan(&existing)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected > 0 {
			if !existing.Active {
				return errSSOLinkConflict
			}
			now := time.Now().UTC()
			if err := tx.Exec(`UPDATE auth.email SET status='VERIFIED',verified_at=COALESCE(verified_at,?) WHERE id=?`, now, existing.EmailID).Error; err != nil {
				return err
			}
			if err := attachProviderIdentity(tx, identity.Provider, identity.Subject, existing.EmailID, identity.AuthTime); err != nil {
				return err
			}
			user = authUser{ID: existing.ID, Email: existing.Email, DisplayName: existing.DisplayName}
			return nil
		}

		displayName := safeDisplayName(identity.DisplayName, identity.Email)
		var created struct{ ID uuid.UUID }
		if err := tx.Raw(`INSERT INTO auth.users(email,display_name,password_hash,active) VALUES (?,?,NULL,true) RETURNING id`, identity.Email, displayName).Scan(&created).Error; err != nil {
			return err
		}
		now := time.Now().UTC()
		var emailRecord struct{ ID uuid.UUID }
		if err := tx.Raw(`
			INSERT INTO auth.email(user_id,address,"primary",status,verified_at)
			VALUES (?,?,true,'VERIFIED',?) RETURNING id`, created.ID, identity.Email, now).Scan(&emailRecord).Error; err != nil {
			return err
		}
		if err := attachProviderIdentity(tx, identity.Provider, identity.Subject, emailRecord.ID, identity.AuthTime); err != nil {
			return err
		}
		user = authUser{ID: created.ID, Email: identity.Email, DisplayName: displayName}
		return nil
	})
	return user, err
}

func loadUserByProviderSubject(tx *gorm.DB, provider, subject string, user *authUser) (bool, error) {
	var result *gorm.DB
	switch provider {
	case ssoGoogle:
		result = tx.Raw(`
			SELECT u.id,e.address AS email,u.display_name
			FROM auth.google_connect p JOIN auth.email e ON e.id=p.email_id JOIN auth.users u ON u.id=e.user_id
			WHERE p.google_user_id=? AND e.deleted=false AND u.active=true LIMIT 1`, subject).Scan(user)
	case ssoApple:
		result = tx.Raw(`
			SELECT u.id,e.address AS email,u.display_name
			FROM auth.apple_connect p JOIN auth.email e ON e.id=p.email_id JOIN auth.users u ON u.id=e.user_id
			WHERE p.sub=? AND e.deleted=false AND u.active=true LIMIT 1`, subject).Scan(user)
	default:
		return false, errors.New("unsupported provider")
	}
	return result.RowsAffected > 0, result.Error
}

func attachProviderIdentity(tx *gorm.DB, provider, subject string, emailID uuid.UUID, authTime time.Time) error {
	if authTime.IsZero() {
		authTime = time.Now().UTC()
	}
	var result *gorm.DB
	switch provider {
	case ssoGoogle:
		result = tx.Exec(`INSERT INTO auth.google_connect(email_id,google_user_id) VALUES (?,?) ON CONFLICT (google_user_id) DO NOTHING`, emailID, subject)
	case ssoApple:
		result = tx.Exec(`INSERT INTO auth.apple_connect(email_id,sub,auth_time) VALUES (?,?,?) ON CONFLICT (sub) DO UPDATE SET auth_time=EXCLUDED.auth_time`, emailID, subject, authTime.UTC())
	default:
		return errors.New("unsupported provider")
	}
	if result.Error != nil {
		return result.Error
	}
	var linked struct{ EmailID uuid.UUID }
	switch provider {
	case ssoGoogle:
		result = tx.Raw(`SELECT email_id FROM auth.google_connect WHERE google_user_id=?`, subject).Scan(&linked)
	case ssoApple:
		result = tx.Raw(`SELECT email_id FROM auth.apple_connect WHERE sub=?`, subject).Scan(&linked)
	}
	if result.Error != nil || result.RowsAffected == 0 || linked.EmailID != emailID {
		return errSSOLinkConflict
	}
	return nil
}

func (a *authAPI) createSSOExchangeCode(ctx context.Context, userID uuid.UUID, provider string) (string, error) {
	code, err := randomOpaque(32)
	if err != nil {
		return "", err
	}
	now := time.Now().UTC()
	expiresAt := now.Add(time.Duration(a.cfg.App.Auth.SSO.ExchangeTTLMinutes) * time.Minute)
	if err := a.db.WithContext(ctx).Exec(`
		INSERT INTO auth.sso_exchange_codes(code_hash,user_id,provider,created_at,expires_at)
		VALUES (?,?,?,?,?)`, opaqueHash(code), userID, provider, now, expiresAt).Error; err != nil {
		return "", err
	}
	return code, nil
}

func (a *authAPI) consumeSSOExchangeCode(ctx context.Context, code string) (authUser, error) {
	var user authUser
	if code == "" {
		return user, errSSOInvalidAttempt
	}
	now := time.Now().UTC()
	err := a.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var record struct {
			UserID    uuid.UUID
			ExpiresAt time.Time
			UsedAt    *time.Time
		}
		result := tx.Raw(`SELECT user_id,expires_at,used_at FROM auth.sso_exchange_codes WHERE code_hash=? FOR UPDATE`, opaqueHash(code)).Scan(&record)
		if result.Error != nil || result.RowsAffected == 0 || record.UsedAt != nil || !now.Before(record.ExpiresAt) {
			return errSSOInvalidAttempt
		}
		result = tx.Raw(`
			SELECT u.id,e.address AS email,u.display_name
			FROM auth.users u JOIN auth.email e ON e.user_id=u.id AND e.deleted=false
			WHERE u.id=? AND u.active=true ORDER BY e."primary" DESC,e.created_at ASC LIMIT 1`, record.UserID).Scan(&user)
		if result.Error != nil || result.RowsAffected == 0 {
			return errSSOInvalidAttempt
		}
		return tx.Exec(`UPDATE auth.sso_exchange_codes SET used_at=? WHERE code_hash=?`, now, opaqueHash(code)).Error
	})
	return user, err
}

func (a *authAPI) redirectSSOResult(c *gin.Context, redirectURI, code, errorCode string) {
	u, err := url.Parse(redirectURI)
	if err != nil || a.validateClientRedirectURI(redirectURI) != nil {
		writeError(c, http.StatusBadRequest, "Invalid SSO redirect")
		return
	}
	query := u.Query()
	if code != "" {
		query.Set("code", code)
	}
	if errorCode != "" {
		query.Set("error", errorCode)
	}
	u.RawQuery = query.Encode()
	c.Redirect(http.StatusSeeOther, u.String())
}

func validateClientRedirectURI(raw string) error {
	_, err := clientRedirectExtensionID(raw)
	return err
}

func clientRedirectExtensionID(raw string) (string, error) {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Scheme != "https" || !extensionRedirectHost.MatchString(strings.ToLower(u.Hostname())) || u.Port() != "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || u.Path != "/vade-sso" {
		return "", errors.New("invalid extension redirect URI")
	}
	return strings.TrimSuffix(strings.ToLower(u.Hostname()), ".chromiumapp.org"), nil
}

func (a *authAPI) validateClientRedirectURI(raw string) error {
	id, err := clientRedirectExtensionID(raw)
	if err != nil {
		return err
	}
	for _, allowed := range a.cfg.App.Auth.SSO.AllowedExtensionIDs {
		if constantStringEqual(id, strings.ToLower(strings.TrimSpace(allowed))) {
			return nil
		}
	}
	return errors.New("extension redirect is not allowed")
}

func randomOpaque(bytes int) (string, error) {
	buffer := make([]byte, bytes)
	if _, err := cryptorand.Read(buffer); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(buffer), nil
}

func opaqueHash(value string) string {
	sum := sha256.Sum256([]byte(value))
	return fmt.Sprintf("%x", sum[:])
}

func pkceChallenge(verifier string) string {
	sum := sha256.Sum256([]byte(verifier))
	return base64.RawURLEncoding.EncodeToString(sum[:])
}

func constantStringEqual(left, right string) bool {
	if len(left) != len(right) {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(left), []byte(right)) == 1
}

func requestFormOrQuery(c *gin.Context, key string) string {
	if value := strings.TrimSpace(c.PostForm(key)); value != "" {
		return value
	}
	return strings.TrimSpace(c.Query(key))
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

func appleClientSecret(teamID, clientID, keyID, rawPrivateKey string, now time.Time) (string, error) {
	key, err := parseApplePrivateKey(rawPrivateKey)
	if err != nil {
		return "", err
	}
	claims := jwt.RegisteredClaims{
		Issuer: teamID, Subject: clientID, Audience: jwt.ClaimStrings{"https://appleid.apple.com"},
		IssuedAt: jwt.NewNumericDate(now.UTC()), ExpiresAt: jwt.NewNumericDate(now.UTC().Add(5 * time.Minute)),
	}
	token := jwt.NewWithClaims(jwt.SigningMethodES256, claims)
	token.Header["kid"] = keyID
	return token.SignedString(key)
}

func parseApplePrivateKey(raw string) (*ecdsa.PrivateKey, error) {
	raw = strings.ReplaceAll(strings.TrimSpace(raw), `\n`, "\n")
	block, _ := pem.Decode([]byte(raw))
	if block == nil {
		return nil, errors.New("invalid Apple private key")
	}
	if parsed, err := x509.ParsePKCS8PrivateKey(block.Bytes); err == nil {
		if key, ok := parsed.(*ecdsa.PrivateKey); ok && key.Curve.Params().Name == "P-256" {
			return key, nil
		}
	}
	if key, err := x509.ParseECPrivateKey(block.Bytes); err == nil && key.Curve.Params().Name == "P-256" {
		return key, nil
	}
	return nil, errors.New("Apple private key must be a P-256 EC key")
}
