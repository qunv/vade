package httpapi

import (
	"context"
	cryptorand "crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	authapp "vade.dev/core/auth/app"
	authmodel "vade.dev/core/auth/model"
	authprovider "vade.dev/core/auth/provider"
)

const (
	ssoGoogle = authprovider.Google
	ssoApple  = authprovider.Apple
)

var (
	errSSOInvalidAttempt      = authapp.ErrInvalidSSOAttempt
	errSSOVerifiedEmailNeeded = authapp.ErrVerifiedEmailNeeded
	extensionRedirectHost     = regexp.MustCompile(`^[a-p]{32}\.chromiumapp\.org$`)
)

type ssoStartRequest struct {
	RedirectURI string `json:"redirect_uri" binding:"required,max=2048"`
	Challenge   string `json:"challenge" binding:"required,len=64"`
}

type ssoExchangeRequest struct {
	Code       string `json:"code" binding:"required,max=1024"`
	Verifier   string `json:"verifier" binding:"required,len=43"`
	IDFA       string `json:"idfa" binding:"omitempty,max=256"`
	ClientType string `json:"client_type" binding:"omitempty,max=40"`
}

type oauthAttempt = authmodel.OAuthAttempt

type providerIdentity = authmodel.ProviderIdentity

func (a *authAPI) ssoProviders(c *gin.Context) {
	_, google := a.provider(ssoGoogle)
	_, apple := a.provider(ssoApple)
	writeOK(c, gin.H{"google": google, "apple": apple})
}

func (a *authAPI) ssoStart(c *gin.Context) {
	a.startSSO(c, nil)
}

func (a *authAPI) passwordSetupStart(c *gin.Context) {
	sessionID := currentSession(c)
	a.startSSO(c, &sessionID)
}

func (a *authAPI) startSSO(c *gin.Context, setupSessionID *uuid.UUID) {
	providerName := strings.ToLower(strings.TrimSpace(c.Param("provider")))
	provider, ok := a.provider(providerName)
	if !ok {
		writeError(c, http.StatusNotFound, "SSO provider is not available")
		return
	}
	var req ssoStartRequest
	if err := c.ShouldBindJSON(&req); err != nil || a.validateClientRedirectURI(req.RedirectURI) != nil ||
		!validExchangeChallenge(req.Challenge) || (setupSessionID != nil && !a.isWebSSORedirect(req.RedirectURI)) {
		writeError(c, http.StatusBadRequest, "Invalid SSO redirect")
		return
	}
	state, err := randomOpaque(32)
	if err != nil {
		writeError(c, http.StatusInternalServerError, "Could not start SSO")
		return
	}
	verifier, err := randomOpaque(48)
	if err != nil {
		writeError(c, http.StatusInternalServerError, "Could not start SSO")
		return
	}
	nonce, err := randomOpaque(32)
	if err != nil {
		writeError(c, http.StatusInternalServerError, "Could not start SSO")
		return
	}

	now := time.Now().UTC()
	expiresAt := now.Add(time.Duration(a.cfg.App.Auth.SSO.AttemptTTLMinutes) * time.Minute)
	_ = a.service.DeleteExpiredSSO(c, now.Add(-time.Hour))
	if err := a.service.CreateOAuthAttempt(c, authmodel.OAuthAttempt{
		Provider: providerName, StateHash: opaqueHash(state), CodeVerifier: verifier, Nonce: nonce,
		ClientRedirectURI: req.RedirectURI, ExchangeChallenge: req.Challenge, SetupSessionID: setupSessionID,
		CreatedAt: now, ExpiresAt: expiresAt,
	}); err != nil {
		writeError(c, http.StatusInternalServerError, "Could not start SSO")
		return
	}
	authorizationURL, err := provider.AuthorizationURL(state, verifier, nonce)
	if err != nil {
		writeError(c, http.StatusInternalServerError, "Could not start SSO")
		return
	}
	writeOK(c, gin.H{"authorization_url": authorizationURL})
}

func (a *authAPI) googleSSOCallback(c *gin.Context) { a.ssoCallback(c, ssoGoogle) }
func (a *authAPI) appleSSOCallback(c *gin.Context)  { a.ssoCallback(c, ssoApple) }

func (a *authAPI) ssoCallback(c *gin.Context, providerName string) {
	provider, ok := a.provider(providerName)
	if !ok {
		writeError(c, http.StatusNotFound, "SSO provider is not available")
		return
	}
	state := requestFormOrQuery(c, "state")
	attempt, err := a.consumeOAuthAttempt(c, providerName, state)
	if err != nil || !validExchangeChallenge(attempt.ExchangeChallenge) {
		writeError(c, http.StatusBadRequest, "Invalid or expired SSO attempt")
		return
	}
	if providerError := requestFormOrQuery(c, "error"); providerError != "" {
		result := "authentication_failed"
		if providerError == "access_denied" {
			result = "authorization_cancelled"
		}
		slog.Warn("sso_callback_failed", "provider", providerName, "stage", "authorization", "result", result)
		a.redirectSSOResult(c, attempt, "", result)
		return
	}
	code := requestFormOrQuery(c, "code")
	if strings.TrimSpace(code) == "" {
		slog.Warn("sso_callback_failed", "provider", providerName, "stage", "missing_authorization_code")
		a.redirectSSOResult(c, attempt, "", "authentication_failed")
		return
	}

	identity, err := provider.Authenticate(c, code, attempt.CodeVerifier, attempt.Nonce)
	if err != nil {
		a.redirectSSOResult(c, attempt, "", "authentication_failed")
		return
	}
	audience := authmodel.SSOAudienceExtension
	if a.isWebSSORedirect(attempt.ClientRedirectURI) {
		audience = authmodel.SSOAudienceWeb
	}
	var user authUser
	if attempt.SetupSessionID != nil {
		audience = authmodel.SSOAudiencePassword
		user, err = a.service.FindProviderUser(c, identity.Provider, identity.Subject)
		if err == nil {
			var setupUser uuid.UUID
			setupUser, err = a.service.ActiveSessionUser(c, *attempt.SetupSessionID)
			if err == nil && setupUser != user.ID {
				err = authapp.ErrSSOLinkConflict
			}
		}
	} else {
		user, err = a.service.ResolveProviderIdentity(c, identity)
	}
	if err != nil {
		reason := "internal"
		switch {
		case errors.Is(err, errSSOVerifiedEmailNeeded):
			reason = "verified_email_needed"
		case errors.Is(err, authapp.ErrSSOLinkConflict):
			reason = "link_conflict"
		}
		slog.Warn("sso_callback_failed", "provider", providerName, "stage", "account_link", "reason", reason)
		a.redirectSSOResult(c, attempt, "", "account_link_failed")
		return
	}
	exchangeCode, err := a.createSSOExchangeCode(c, user.ID, audience, attempt)
	if err != nil {
		slog.Warn("sso_callback_failed", "provider", providerName, "stage", "web_exchange_code")
		a.redirectSSOResult(c, attempt, "", "authentication_failed")
		return
	}
	a.redirectSSOResult(c, attempt, exchangeCode, "")
}

func (a *authAPI) ssoExchange(c *gin.Context) {
	var req ssoExchangeRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		writeError(c, http.StatusBadRequest, "Invalid SSO exchange")
		return
	}
	user, err := a.consumeSSOExchangeCode(c, req.Code, req.Verifier, authmodel.SSOAudienceExtension)
	if err != nil {
		writeError(c, http.StatusUnauthorized, "Invalid or expired SSO exchange")
		return
	}
	payload, err := a.createSession(c, user, req.IDFA, req.ClientType)
	if err != nil {
		writeError(c, http.StatusInternalServerError, "Could not create session")
		return
	}
	writeOK(c, payload)
}

func (a *authAPI) provider(name string) (authprovider.IdentityProvider, bool) {
	if a.providers == nil {
		return nil, false
	}
	provider, ok := a.providers[name]
	return provider, ok && provider != nil
}

func (a *authAPI) consumeOAuthAttempt(ctx context.Context, provider, state string) (oauthAttempt, error) {
	if strings.TrimSpace(state) == "" {
		return oauthAttempt{}, errSSOInvalidAttempt
	}
	return a.service.ConsumeOAuthAttempt(ctx, provider, opaqueHash(state), time.Now().UTC())
}

func (a *authAPI) createSSOExchangeCode(ctx context.Context, userID uuid.UUID, audience string, attempt oauthAttempt) (string, error) {
	code, err := randomOpaque(32)
	if err != nil {
		return "", err
	}
	now := time.Now().UTC()
	expiresAt := now.Add(time.Duration(a.cfg.App.Auth.SSO.ExchangeTTLMinutes) * time.Minute)
	if err := a.service.CreateSSOExchangeCode(ctx, authmodel.SSOExchangeCode{
		CodeHash: opaqueHash(code), UserID: userID, Provider: attempt.Provider, Audience: audience,
		ExchangeChallenge: attempt.ExchangeChallenge, SetupSessionID: attempt.SetupSessionID,
		CreatedAt: now, ExpiresAt: expiresAt,
	}); err != nil {
		return "", err
	}
	return code, nil
}

func (a *authAPI) consumeSSOExchangeCode(ctx context.Context, code, verifier, audience string) (authUser, error) {
	code = strings.TrimSpace(code)
	if code == "" || !validExchangeVerifier(verifier) {
		return authUser{}, errSSOInvalidAttempt
	}
	return a.service.ConsumeSSOExchangeCode(ctx, opaqueHash(code), audience, opaqueHash(verifier), time.Now().UTC())
}

func validExchangeChallenge(challenge string) bool {
	raw, err := hex.DecodeString(challenge)
	return err == nil && len(raw) == 32 && challenge == strings.ToLower(challenge)
}

func validExchangeVerifier(verifier string) bool {
	raw, err := base64.RawURLEncoding.Strict().DecodeString(verifier)
	return err == nil && len(verifier) == 43 && len(raw) == 32
}

func (a *authAPI) redirectSSOResult(c *gin.Context, attempt oauthAttempt, code, errorCode string) {
	redirectURI := attempt.ClientRedirectURI
	u, err := url.Parse(redirectURI)
	if err != nil || a.validateClientRedirectURI(redirectURI) != nil {
		writeError(c, http.StatusBadRequest, "Invalid SSO redirect")
		return
	}
	result := url.Values{}
	if code != "" {
		result.Set("code", code)
	}
	if errorCode != "" {
		result.Set("error", errorCode)
	}
	if a.isWebSSORedirect(redirectURI) {
		if attempt.SetupSessionID != nil {
			result.Set("password_setup", "1")
		}
		// The web callback reads the code from the fragment, which never reaches
		// server logs or the Referer header.
		u.Fragment = ""
		u.RawFragment = ""
		c.Redirect(http.StatusSeeOther, u.String()+"#"+result.Encode())
		return
	}
	query := u.Query()
	for key, values := range result {
		query[key] = values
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
	if a.isWebSSORedirect(raw) {
		return nil
	}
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
