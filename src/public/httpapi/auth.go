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
	authprovider "vade.dev/core/auth/provider"
	appconfig "vade.dev/public/config"
)

type authUser = authmodel.User

type signupRequest struct {
	DisplayName string `json:"display_name" binding:"required,max=256"`
	Email       string `json:"email" binding:"required,email,max=320"`
	Password    string `json:"password" binding:"required,min=6,max=72"`
}

type signinRequest struct {
	Email      string `json:"email" binding:"required,email,max=320"`
	Password   string `json:"password" binding:"required,max=72"`
	IDFA       string `json:"idfa" binding:"omitempty,max=256"`
	ClientType string `json:"client_type" binding:"omitempty,max=40"`
}

type createPasswordRequest struct {
	Password string `json:"password" binding:"required,min=6,max=72"`
	Code     string `json:"code" binding:"required,len=43"`
	Verifier string `json:"verifier" binding:"required,len=43"`
}

type changePasswordRequest struct {
	CurrentPassword string `json:"current_password" binding:"required,min=6,max=72"`
	NewPassword     string `json:"new_password" binding:"required,min=6,max=72"`
}

type authAPI struct {
	service   *authapp.Service
	cfg       appconfig.Config
	providers map[string]authprovider.IdentityProvider
}

func newAuthAPI(service *authapp.Service, cfg appconfig.Config, providers map[string]authprovider.IdentityProvider) *authAPI {
	return &authAPI{service: service, cfg: cfg, providers: providers}
}

func (a *authAPI) signup(c *gin.Context) {
	var req signupRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		writeError(c, http.StatusBadRequest, "Invalid signup request")
		return
	}
	user, err := a.service.SignUp(c, req.DisplayName, req.Email, req.Password)
	if errors.Is(err, authapp.ErrDuplicateEmail) {
		writeError(c, http.StatusConflict, "Email already exists")
		return
	}
	if err != nil {
		writeError(c, http.StatusInternalServerError, "Could not create account")
		return
	}
	writeOK(c, gin.H{"message": "Sign up successful", "user_id": user.ID.String()})
}

func (a *authAPI) signin(c *gin.Context) {
	var req signinRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		writeError(c, http.StatusBadRequest, "Invalid sign-in request")
		return
	}
	result, err := a.service.SignIn(c, req.Email, req.Password, req.IDFA, req.ClientType, c.Request.UserAgent())
	if errors.Is(err, authapp.ErrInvalidCredentials) {
		writeError(c, http.StatusUnauthorized, "Invalid email or password")
		return
	}
	if err != nil {
		writeError(c, http.StatusInternalServerError, "Could not create session")
		return
	}
	writeOK(c, sessionPayload(result))
}

func (a *authAPI) createSession(c *gin.Context, user authUser, clientKeyValue, clientTypeValue string) (gin.H, error) {
	result, err := a.service.CreateSession(c, user, clientKeyValue, clientTypeValue, c.Request.UserAgent())
	if err != nil {
		return nil, err
	}
	return sessionPayload(result), nil
}

func (a *authAPI) refresh(c *gin.Context) {
	result, err := a.service.Refresh(c, bearer(c), c.Request.UserAgent())
	if err != nil {
		writeError(c, http.StatusUnauthorized, "Invalid refresh token")
		return
	}
	writeOK(c, gin.H{
		"access_token": result.AccessToken, "refresh_token": result.RefreshToken, "session_id": result.SessionID.String(),
		"refresh_expires_at": result.RefreshExpiresAt.Format(time.RFC3339Nano),
	})
}

func (a *authAPI) logout(c *gin.Context) {
	a.service.Logout(c, bearer(c), c.Request.UserAgent())
	writeOK(c, gin.H{"message": "Signed out"})
}

func (a *authAPI) logoutAll(c *gin.Context) {
	if err := a.service.LogoutAll(c, currentUser(c)); err != nil {
		writeError(c, http.StatusInternalServerError, "Could not revoke sessions")
		return
	}
	writeOK(c, gin.H{"message": "All sessions revoked"})
}

func (a *authAPI) passwordStatus(c *gin.Context) {
	hasPassword, err := a.service.HasPassword(c, currentUser(c))
	if err != nil {
		writeError(c, http.StatusInternalServerError, "Could not load password status")
		return
	}
	writeOK(c, gin.H{"has_password": hasPassword})
}

func (a *authAPI) createPassword(c *gin.Context) {
	var req createPasswordRequest
	if err := c.ShouldBindJSON(&req); err != nil || !validExchangeVerifier(req.Verifier) {
		writeError(c, http.StatusBadRequest, "Invalid password setup request")
		return
	}
	if err := a.service.CreatePassword(c, currentUser(c), currentSession(c), req.Password, opaqueHash(req.Code), opaqueHash(req.Verifier)); err != nil {
		switch {
		case errors.Is(err, authapp.ErrInvalidPassword):
			writeError(c, http.StatusBadRequest, "Invalid password setup request")
		case errors.Is(err, authapp.ErrPasswordAlreadySet):
			writeError(c, http.StatusConflict, "Password is already set")
		case errors.Is(err, authapp.ErrPasswordProof):
			writeError(c, http.StatusForbidden, "Password setup requires SSO confirmation")
		default:
			writeError(c, http.StatusInternalServerError, "Could not create password")
		}
		return
	}
	writeOK(c, gin.H{"has_password": true, "message": "Password created"})
}

func (a *authAPI) changePassword(c *gin.Context) {
	var req changePasswordRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		writeError(c, http.StatusBadRequest, "Invalid password change request")
		return
	}
	if err := a.service.ChangePassword(c, currentUser(c), req.CurrentPassword, req.NewPassword); err != nil {
		switch {
		case errors.Is(err, authapp.ErrInvalidPassword):
			writeError(c, http.StatusBadRequest, "Invalid password change request")
		case errors.Is(err, authapp.ErrInvalidCurrentPassword):
			writeError(c, http.StatusForbidden, "Current password is incorrect")
		case errors.Is(err, authapp.ErrPasswordNotSet):
			writeError(c, http.StatusConflict, "Password is not set")
		default:
			writeError(c, http.StatusInternalServerError, "Could not change password")
		}
		return
	}
	writeOK(c, gin.H{"has_password": true, "message": "Password changed"})
}

func (a *authAPI) sessions(c *gin.Context) {
	sessions, err := a.service.Sessions(c, currentUser(c))
	if err != nil {
		writeError(c, http.StatusInternalServerError, "Could not list sessions")
		return
	}
	current := currentSession(c)
	now := time.Now().UTC()
	items := make([]gin.H, 0, len(sessions))
	for _, session := range sessions {
		items = append(items, gin.H{
			"id": session.ID.String(), "client_key": session.ClientKey, "client_type": session.ClientType,
			"user_agent": session.UserAgent, "rotation_count": session.RotationCount,
			"created_at": session.CreatedAt.UTC().Format(time.RFC3339Nano), "last_used_at": session.LastUsedAt.UTC().Format(time.RFC3339Nano),
			"expires_at": session.ExpiresAt.UTC().Format(time.RFC3339Nano), "revoked_at": formatTimePtr(session.RevokedAt),
			"revoke_reason": session.RevokeReason, "active": session.RevokedAt == nil && now.Before(session.ExpiresAt),
			"current": session.ID == current,
		})
	}
	writeOK(c, gin.H{"items": items})
}

func (a *authAPI) revokeSession(c *gin.Context) {
	sessionID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		writeError(c, http.StatusBadRequest, "Invalid session")
		return
	}
	found, err := a.service.RevokeSession(c, currentUser(c), sessionID)
	if err != nil {
		writeError(c, http.StatusInternalServerError, "Could not revoke session")
		return
	}
	if !found {
		writeError(c, http.StatusNotFound, "Session not found")
		return
	}
	writeOK(c, gin.H{"id": sessionID.String(), "revoked": true})
}

func (a *authAPI) middleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		userID, sessionID, err := a.service.AuthenticateAccess(c.Request.Context(), bearer(c))
		if err != nil {
			if errors.Is(err, authapp.ErrInvalidAccessToken) {
				writeError(c, http.StatusUnauthorized, "Unauthorized")
			} else {
				writeError(c, http.StatusServiceUnavailable, "Could not validate session")
			}
			c.Abort()
			return
		}
		c.Set("user_id", userID)
		if sessionID != uuid.Nil {
			c.Set("session_id", sessionID)
		}
		c.Next()
	}
}

func sessionPayload(result authmodel.SessionResult) gin.H {
	return gin.H{
		"access_token": result.AccessToken, "refresh_token": result.RefreshToken, "session_id": result.SessionID.String(),
		"refresh_expires_at": result.RefreshExpiresAt.Format(time.RFC3339Nano),
		"user":               gin.H{"id": result.User.ID.String(), "email": result.User.Email, "display_name": result.User.DisplayName},
	}
}

func bearer(c *gin.Context) string {
	header := strings.TrimSpace(c.GetHeader("Authorization"))
	if len(header) < 8 || !strings.EqualFold(header[:7], "Bearer ") {
		return ""
	}
	return strings.TrimSpace(header[7:])
}

func currentUser(c *gin.Context) uuid.UUID {
	value, ok := c.Get("user_id")
	if !ok {
		return uuid.Nil
	}
	id, _ := value.(uuid.UUID)
	return id
}

func currentSession(c *gin.Context) uuid.UUID {
	value, ok := c.Get("session_id")
	if !ok {
		return uuid.Nil
	}
	id, _ := value.(uuid.UUID)
	return id
}
