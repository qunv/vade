package httpapi

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	authapp "vade.dev/core/auth/app"
	authmodel "vade.dev/core/auth/model"
)

// Cookie-based authentication for the web app (WEB_APP_PLAN.md §3.3).
//
// The refresh token lives only in an HttpOnly, SameSite=Strict cookie scoped to
// /v1/auth/web; the access token is returned in the body and kept in memory by the
// page. Every cookie-reading endpoint sits behind webGuard, which requires an
// allowed Origin and the X-Vade-Client header. That header is deliberately absent
// from the CORS allow-list, so cross-origin pages cannot send it.
const (
	webRefreshCookie = "vade_rt"
	webCookiePath    = "/v1/auth/web"
	webClientHeader  = "X-Vade-Client"
	webClientValue   = "web"
	webClientType    = "WEB"
	webHandoffTTL    = time.Minute
	webHandoffPath   = "/auth/handoff"
	webSSOPath       = "/auth/sso/callback"
)

type webSigninRequest struct {
	Email    string `json:"email" binding:"required,email,max=320"`
	Password string `json:"password" binding:"required,max=72"`
}

type webCodeRequest struct {
	Code string `json:"code" binding:"required,max=1024"`
}

func noStore() gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		c.Next()
	}
}

// webGuard rejects anything that is not a same-origin request from the web app.
func (a *authAPI) webGuard() gin.HandlerFunc {
	allowed := make(map[string]struct{})
	for _, origin := range a.cfg.App.Web.EffectiveOrigins() {
		allowed[origin] = struct{}{}
	}
	return func(c *gin.Context) {
		if !a.cfg.App.Web.Enabled {
			writeError(c, http.StatusNotFound, "Web app is not enabled")
			c.Abort()
			return
		}
		_, originAllowed := allowed[c.GetHeader("Origin")]
		site := c.GetHeader("Sec-Fetch-Site")
		if !originAllowed || c.GetHeader(webClientHeader) != webClientValue || (site != "" && site != "same-origin") {
			writeError(c, http.StatusForbidden, "Forbidden web request")
			c.Abort()
			return
		}
		c.Next()
	}
}

func (a *authAPI) webSignin(c *gin.Context) {
	var req webSigninRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		writeError(c, http.StatusBadRequest, "Invalid sign-in request")
		return
	}
	result, err := a.service.SignIn(c, req.Email, req.Password, "", webClientType, c.Request.UserAgent())
	if errors.Is(err, authapp.ErrInvalidCredentials) {
		writeError(c, http.StatusUnauthorized, "Invalid email or password")
		return
	}
	if err != nil {
		writeError(c, http.StatusInternalServerError, "Could not create session")
		return
	}
	a.writeWebSession(c, result)
}

func (a *authAPI) webRefresh(c *gin.Context) {
	raw := webRefreshToken(c)
	if raw == "" {
		writeError(c, http.StatusUnauthorized, "No web session")
		return
	}
	result, err := a.service.Refresh(c, raw, c.Request.UserAgent())
	if err != nil {
		a.clearRefreshCookie(c)
		writeError(c, http.StatusUnauthorized, "Invalid web session")
		return
	}
	user, err := a.service.ActiveUser(c, result.User.ID)
	if err != nil {
		// Revoke the freshly rotated session so a deactivated account cannot keep refreshing.
		a.service.Logout(c, result.RefreshToken, c.Request.UserAgent())
		a.clearRefreshCookie(c)
		if errors.Is(err, authapp.ErrUserNotFound) {
			writeError(c, http.StatusUnauthorized, "Invalid web session")
		} else {
			writeError(c, http.StatusInternalServerError, "Could not restore session")
		}
		return
	}
	result.User = user
	a.writeWebSession(c, result)
}

func (a *authAPI) webLogout(c *gin.Context) {
	if raw := webRefreshToken(c); raw != "" {
		a.service.Logout(c, raw, c.Request.UserAgent())
	}
	a.clearRefreshCookie(c)
	writeOK(c, gin.H{"message": "Signed out"})
}

// webHandoffCreate is called by the extension with its Bearer access token. The
// returned code opens the web app signed in; see WEB_APP_PLAN.md §3.4.
func (a *authAPI) webHandoffCreate(c *gin.Context) {
	if !a.cfg.App.Web.Enabled {
		writeError(c, http.StatusNotFound, "Web app is not enabled")
		return
	}
	sessionID := currentSession(c)
	if sessionID == uuid.Nil {
		writeError(c, http.StatusUnauthorized, "A session-bound access token is required")
		return
	}
	code, err := randomOpaque(32)
	if err != nil {
		writeError(c, http.StatusInternalServerError, "Could not create handoff")
		return
	}
	now := time.Now().UTC()
	expiresAt := now.Add(webHandoffTTL)
	_ = a.service.DeleteExpiredSSO(c, now.Add(-time.Hour))
	if err := a.service.CreateWebHandoffCode(c, authmodel.WebHandoffCode{
		CodeHash: opaqueHash(code), UserID: currentUser(c), SourceSessionID: sessionID, CreatedAt: now, ExpiresAt: expiresAt,
	}); err != nil {
		writeError(c, http.StatusInternalServerError, "Could not create handoff")
		return
	}
	writeOK(c, gin.H{
		"code":        code,
		"expires_at":  expiresAt.Format(time.RFC3339Nano),
		"handoff_url": a.webURL(webHandoffPath),
	})
}

func (a *authAPI) webHandoffExchange(c *gin.Context) {
	var req webCodeRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		writeError(c, http.StatusBadRequest, "Invalid handoff")
		return
	}
	code := strings.TrimSpace(req.Code)
	if code == "" {
		writeError(c, http.StatusUnauthorized, "Invalid or expired handoff")
		return
	}
	user, err := a.service.ConsumeWebHandoffCode(c, opaqueHash(code), time.Now().UTC())
	if err != nil {
		if errors.Is(err, authapp.ErrInvalidHandoff) {
			writeError(c, http.StatusUnauthorized, "Invalid or expired handoff")
		} else {
			writeError(c, http.StatusInternalServerError, "Could not complete handoff")
		}
		return
	}
	a.startWebSession(c, user)
}

func (a *authAPI) webSSOExchange(c *gin.Context) {
	var req struct {
		webCodeRequest
		Verifier string `json:"verifier" binding:"required,len=43"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		writeError(c, http.StatusBadRequest, "Invalid SSO exchange")
		return
	}
	user, err := a.consumeSSOExchangeCode(c, req.Code, req.Verifier, authmodel.SSOAudienceWeb)
	if err != nil {
		writeError(c, http.StatusUnauthorized, "Invalid or expired SSO exchange")
		return
	}
	a.startWebSession(c, user)
}

func (a *authAPI) startWebSession(c *gin.Context, user authUser) {
	result, err := a.service.CreateSession(c, user, "", webClientType, c.Request.UserAgent())
	if err != nil {
		writeError(c, http.StatusInternalServerError, "Could not create session")
		return
	}
	a.writeWebSession(c, result)
}

// writeWebSession sets the refresh cookie and returns everything except the refresh token.
func (a *authAPI) writeWebSession(c *gin.Context, result authmodel.SessionResult) {
	a.setRefreshCookie(c, result.RefreshToken, result.RefreshExpiresAt)
	accessTTL := time.Duration(a.cfg.App.Auth.AccessTokenTTLMinutes) * time.Minute
	writeOK(c, gin.H{
		"access_token":      result.AccessToken,
		"access_expires_at": time.Now().UTC().Add(accessTTL).Format(time.RFC3339Nano),
		"session_id":        result.SessionID.String(),
		"user":              gin.H{"id": result.User.ID.String(), "email": result.User.Email, "display_name": result.User.DisplayName},
	})
}

// The cookie is always Secure. Chrome and Firefox accept Secure cookies on
// http://localhost, so local development works without TLS; Safari does not and
// needs HTTPS for local testing.
func (a *authAPI) setRefreshCookie(c *gin.Context, token string, expiresAt time.Time) {
	maxAge := int(time.Until(expiresAt).Seconds())
	if maxAge < 1 {
		maxAge = 1
	}
	http.SetCookie(c.Writer, &http.Cookie{
		Name: webRefreshCookie, Value: token, Path: webCookiePath, MaxAge: maxAge,
		HttpOnly: true, Secure: true, SameSite: http.SameSiteStrictMode,
	})
}

func (a *authAPI) clearRefreshCookie(c *gin.Context) {
	http.SetCookie(c.Writer, &http.Cookie{
		Name: webRefreshCookie, Value: "", Path: webCookiePath, MaxAge: -1,
		HttpOnly: true, Secure: true, SameSite: http.SameSiteStrictMode,
	})
}

func webRefreshToken(c *gin.Context) string {
	cookie, err := c.Request.Cookie(webRefreshCookie)
	if err != nil {
		return ""
	}
	return strings.TrimSpace(cookie.Value)
}

func (a *authAPI) webURL(path string) string {
	return strings.TrimRight(a.cfg.App.Web.PublicURL, "/") + path
}

// isWebSSORedirect reports whether raw is the web app's SSO callback. It is an
// exact match against the configured public URL; nothing else is accepted.
func (a *authAPI) isWebSSORedirect(raw string) bool {
	return a.cfg.App.Web.Enabled && strings.TrimSpace(a.cfg.App.Web.PublicURL) != "" && raw == a.webURL(webSSOPath)
}
