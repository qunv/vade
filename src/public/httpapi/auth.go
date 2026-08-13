package httpapi

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v4"
	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
	appconfig "vade.dev/public/config"
)

const (
	tokenAccess  = "access"
	tokenRefresh = "refresh"
)

var errInvalidRefreshSession = errors.New("invalid refresh session")

type authUser struct {
	ID           uuid.UUID
	Email        string
	DisplayName  string
	PasswordHash string
}

type tokenClaims struct {
	Type      string `json:"typ"`
	SessionID string `json:"sid,omitempty"`
	jwt.RegisteredClaims
}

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

type authSession struct {
	ID               uuid.UUID
	UserID           uuid.UUID
	ClientKey        *string
	ClientType       *string
	UserAgent        *string
	RefreshTokenHash string
	RotationCount    int
	CreatedAt        time.Time
	LastUsedAt       time.Time
	ExpiresAt        time.Time
	RevokedAt        *time.Time
	RevokeReason     *string
	UserActive       bool
}

type authAPI struct {
	db         *gorm.DB
	secret     []byte
	accessTTL  time.Duration
	refreshTTL time.Duration
	cfg        appconfig.Config
	httpClient *http.Client
}

func newAuthAPI(db *gorm.DB, cfg appconfig.Config) *authAPI {
	return &authAPI{
		db: db, secret: []byte(cfg.App.Auth.JWTSecret),
		accessTTL:  time.Duration(cfg.App.Auth.AccessTokenTTLMinutes) * time.Minute,
		refreshTTL: time.Duration(cfg.App.Auth.RefreshTokenTTLMinutes) * time.Minute,
		cfg:        cfg, httpClient: &http.Client{Timeout: 10 * time.Second},
	}
}

func (a *authAPI) signup(c *gin.Context) {
	var req signupRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		writeError(c, 400, "Invalid signup request")
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		writeError(c, 500, "Could not create account")
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))
	displayName := strings.TrimSpace(req.DisplayName)
	var created struct{ ID uuid.UUID }
	err = a.db.WithContext(c).Transaction(func(tx *gorm.DB) error {
		if err := tx.Raw(`INSERT INTO auth.users (email,display_name,password_hash) VALUES (?,?,?) RETURNING id`, email, displayName, string(hash)).Scan(&created).Error; err != nil {
			return err
		}
		if err := tx.Exec(`INSERT INTO auth.email (user_id,address,"primary",status) VALUES (?,?,true,'PENDING')`, created.ID, email).Error; err != nil {
			return err
		}
		return tx.Exec(`INSERT INTO auth.password (user_id,active,bcrypt_hash) VALUES (?,true,?)`, created.ID, string(hash)).Error
	})
	if err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "duplicate") {
			writeError(c, 409, "Email already exists")
			return
		}
		writeError(c, 500, "Could not create account")
		return
	}
	writeOK(c, gin.H{"message": "Sign up successful", "user_id": created.ID.String()})
}

func (a *authAPI) signin(c *gin.Context) {
	var req signinRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		writeError(c, 400, "Invalid sign-in request")
		return
	}
	var user authUser
	result := a.db.WithContext(c).Raw(`
		SELECT u.id,e.address AS email,u.display_name,p.bcrypt_hash AS password_hash
		FROM auth.users u
		JOIN auth.email e ON e.user_id=u.id AND e.deleted=false
		JOIN auth.password p ON p.user_id=u.id AND p.active=true
		WHERE lower(e.address)=lower(?) AND u.active=true
		ORDER BY e."primary" DESC,e.created_at ASC LIMIT 1`, strings.TrimSpace(req.Email)).Scan(&user)
	if result.Error != nil || result.RowsAffected == 0 || bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(req.Password)) != nil {
		writeError(c, 401, "Invalid email or password")
		return
	}
	payload, err := a.createSession(c, user, req.IDFA, req.ClientType)
	if err != nil {
		writeError(c, 500, "Could not create session")
		return
	}
	writeOK(c, payload)
}

func (a *authAPI) createSession(c *gin.Context, user authUser, clientKeyValue, clientTypeValue string) (gin.H, error) {
	now := time.Now().UTC()
	sessionID := uuid.New()
	expiresAt := now.Add(a.refreshTTL)
	access, err := a.issueAt(user.ID, sessionID, tokenAccess, now, now.Add(a.accessTTL))
	if err != nil {
		return nil, err
	}
	refresh, err := a.issueAt(user.ID, sessionID, tokenRefresh, now, expiresAt)
	if err != nil {
		return nil, err
	}
	clientKey := nullableSessionMetadata(clientKeyValue, 256)
	clientType := nullableSessionMetadata(strings.ToUpper(clientTypeValue), 40)
	userAgent := nullableSessionMetadata(c.Request.UserAgent(), 512)
	if err := a.db.WithContext(c).Exec(`
		INSERT INTO auth.sessions
			(id,user_id,client_key,client_type,user_agent,refresh_token_hash,created_at,last_used_at,expires_at)
		VALUES (?,?,?,?,?,?,?,?,?)`,
		sessionID, user.ID, clientKey, clientType, userAgent, refreshTokenHash(refresh), now, now, expiresAt,
	).Error; err != nil {
		return nil, err
	}
	return gin.H{
		"access_token": access, "refresh_token": refresh, "session_id": sessionID.String(),
		"refresh_expires_at": expiresAt.Format(time.RFC3339Nano),
		"user":               gin.H{"id": user.ID.String(), "email": user.Email, "display_name": user.DisplayName},
	}, nil
}

func (a *authAPI) refresh(c *gin.Context) {
	raw := bearer(c)
	claims, err := a.parse(raw, tokenRefresh)
	if err != nil {
		writeError(c, 401, "Invalid refresh token")
		return
	}
	userID, err := uuid.Parse(claims.Subject)
	if err != nil {
		writeError(c, 401, "Invalid refresh token")
		return
	}
	sessionID, sessionErr := uuid.Parse(claims.SessionID)
	legacyRefresh := sessionErr != nil && strings.TrimSpace(claims.SessionID) == ""
	if sessionErr != nil && !legacyRefresh {
		writeError(c, 401, "Invalid refresh token")
		return
	}
	if legacyRefresh {
		if claims.ExpiresAt == nil || claims.ExpiresAt.Time.IsZero() {
			writeError(c, 401, "Invalid refresh token")
			return
		}
		sessionID = legacyRefreshSessionID(raw)
	}

	now := time.Now().UTC()
	var access, rotatedRefresh string
	var expiresAt time.Time
	reuseDetected := false
	err = a.db.WithContext(c).Transaction(func(tx *gorm.DB) error {
		if legacyRefresh {
			legacyExpiry := claims.ExpiresAt.Time.UTC()
			if !now.Before(legacyExpiry) {
				return errInvalidRefreshSession
			}
			if err := tx.Exec(`
				INSERT INTO auth.sessions (id,user_id,client_type,user_agent,refresh_token_hash,created_at,last_used_at,expires_at)
				VALUES (?,?,?,?,?,?,?,?)
				ON CONFLICT (id) DO NOTHING`,
				sessionID, userID, "LEGACY_UPGRADE", nullableSessionMetadata(c.Request.UserAgent(), 512), refreshTokenHash(raw), now, now, legacyExpiry,
			).Error; err != nil {
				return err
			}
		}
		var session authSession
		result := tx.Raw(`
			SELECT s.id,s.user_id,s.client_key,s.client_type,s.user_agent,s.refresh_token_hash,
			       s.rotation_count,s.created_at,s.last_used_at,s.expires_at,s.revoked_at,s.revoke_reason,
			       u.active AS user_active
			FROM auth.sessions s
			JOIN auth.users u ON u.id=s.user_id
			WHERE s.id=? AND s.user_id=?
			FOR UPDATE OF s`, sessionID, userID).Scan(&session)
		if result.Error != nil || result.RowsAffected == 0 || session.RevokedAt != nil || !session.UserActive || !now.Before(session.ExpiresAt) {
			return errInvalidRefreshSession
		}
		providedHash := refreshTokenHash(raw)
		if len(providedHash) != len(session.RefreshTokenHash) || subtle.ConstantTimeCompare([]byte(providedHash), []byte(session.RefreshTokenHash)) != 1 {
			reuseDetected = true
			if err := tx.Exec(`UPDATE auth.sessions SET revoked_at=?, revoke_reason='REFRESH_REUSE' WHERE id=? AND revoked_at IS NULL`, now, sessionID).Error; err != nil {
				return err
			}
			return nil
		}

		expiresAt = session.ExpiresAt.UTC()
		access, err = a.issueAt(userID, sessionID, tokenAccess, now, now.Add(a.accessTTL))
		if err != nil {
			return err
		}
		rotatedRefresh, err = a.issueAt(userID, sessionID, tokenRefresh, now, expiresAt)
		if err != nil {
			return err
		}
		return tx.Exec(`
			UPDATE auth.sessions
			SET refresh_token_hash=?, last_used_at=?, rotation_count=rotation_count+1
			WHERE id=?`, refreshTokenHash(rotatedRefresh), now, sessionID).Error
	})
	if err != nil || reuseDetected {
		writeError(c, 401, "Invalid refresh token")
		return
	}
	writeOK(c, gin.H{
		"access_token": access, "refresh_token": rotatedRefresh, "session_id": sessionID.String(),
		"refresh_expires_at": expiresAt.Format(time.RFC3339Nano),
	})
}

func (a *authAPI) logout(c *gin.Context) {
	raw := bearer(c)
	claims, err := a.parse(raw, tokenRefresh)
	if err == nil {
		userID, userErr := uuid.Parse(claims.Subject)
		if userErr == nil {
			now := time.Now().UTC()
			if sessionID, sessionErr := uuid.Parse(claims.SessionID); sessionErr == nil {
				_ = a.db.WithContext(c).Exec(`
					UPDATE auth.sessions SET revoked_at=COALESCE(revoked_at,?), revoke_reason=COALESCE(revoke_reason,'LOGOUT')
					WHERE id=? AND user_id=?`, now, sessionID, userID).Error
			} else if strings.TrimSpace(claims.SessionID) == "" && claims.ExpiresAt != nil && now.Before(claims.ExpiresAt.Time) {
				sessionID := legacyRefreshSessionID(raw)
				_ = a.db.WithContext(c).Exec(`
					INSERT INTO auth.sessions (id,user_id,client_type,user_agent,refresh_token_hash,created_at,last_used_at,expires_at,revoked_at,revoke_reason)
					VALUES (?,?,?,?,?,?,?,?,?,'LOGOUT')
					ON CONFLICT (id) DO UPDATE SET revoked_at=COALESCE(auth.sessions.revoked_at,EXCLUDED.revoked_at), revoke_reason=COALESCE(auth.sessions.revoke_reason,'LOGOUT')`,
					sessionID, userID, "LEGACY_UPGRADE", nullableSessionMetadata(c.Request.UserAgent(), 512), refreshTokenHash(raw), now, now, claims.ExpiresAt.Time.UTC(), now,
				).Error
			}
		}
	}
	writeOK(c, gin.H{"message": "Signed out"})
}

func (a *authAPI) logoutAll(c *gin.Context) {
	now := time.Now().UTC()
	if err := a.db.WithContext(c).Exec(`
		UPDATE auth.sessions SET revoked_at=COALESCE(revoked_at,?), revoke_reason=COALESCE(revoke_reason,'LOGOUT_ALL')
		WHERE user_id=? AND revoked_at IS NULL`, now, currentUser(c)).Error; err != nil {
		writeError(c, 500, "Could not revoke sessions")
		return
	}
	writeOK(c, gin.H{"message": "All sessions revoked"})
}

func (a *authAPI) sessions(c *gin.Context) {
	var sessions []authSession
	if err := a.db.WithContext(c).Raw(`
		SELECT id,user_id,client_key,client_type,user_agent,rotation_count,created_at,last_used_at,expires_at,revoked_at,revoke_reason
		FROM auth.sessions WHERE user_id=? ORDER BY created_at DESC,id DESC LIMIT 100`, currentUser(c)).Scan(&sessions).Error; err != nil {
		writeError(c, 500, "Could not list sessions")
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
		writeError(c, 400, "Invalid session")
		return
	}
	now := time.Now().UTC()
	result := a.db.WithContext(c).Exec(`
		UPDATE auth.sessions SET revoked_at=COALESCE(revoked_at,?), revoke_reason=COALESCE(revoke_reason,'USER_REVOKED')
		WHERE id=? AND user_id=?`, now, sessionID, currentUser(c))
	if result.Error != nil {
		writeError(c, 500, "Could not revoke session")
		return
	}
	if result.RowsAffected == 0 {
		writeError(c, 404, "Session not found")
		return
	}
	writeOK(c, gin.H{"id": sessionID.String(), "revoked": true})
}

func (a *authAPI) middleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		claims, err := a.parse(bearer(c), tokenAccess)
		if err != nil {
			writeError(c, 401, "Unauthorized")
			c.Abort()
			return
		}
		userID, err := uuid.Parse(claims.Subject)
		if err != nil {
			writeError(c, 401, "Unauthorized")
			c.Abort()
			return
		}
		c.Set("user_id", userID)
		if sessionID, err := uuid.Parse(claims.SessionID); err == nil {
			c.Set("session_id", sessionID)
		}
		c.Next()
	}
}

func (a *authAPI) issueAt(userID, sessionID uuid.UUID, tokenType string, issuedAt, expiresAt time.Time) (string, error) {
	claims := tokenClaims{
		Type: tokenType, SessionID: sessionID.String(),
		RegisteredClaims: jwt.RegisteredClaims{
			ID: uuid.NewString(), Subject: userID.String(),
			IssuedAt: jwt.NewNumericDate(issuedAt.UTC()), ExpiresAt: jwt.NewNumericDate(expiresAt.UTC()),
		},
	}
	return jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(a.secret)
}

func (a *authAPI) parse(raw, wantType string) (*tokenClaims, error) {
	if raw == "" {
		return nil, errors.New("missing token")
	}
	claims := &tokenClaims{}
	token, err := jwt.ParseWithClaims(raw, claims, func(token *jwt.Token) (any, error) {
		if token.Method.Alg() != jwt.SigningMethodHS256.Alg() {
			return nil, errors.New("unexpected signing method")
		}
		return a.secret, nil
	})
	if err != nil || !token.Valid || claims.Type != wantType || strings.TrimSpace(claims.Subject) == "" {
		return nil, errors.New("invalid token")
	}
	return claims, nil
}

func refreshIdentity(claims *tokenClaims) (uuid.UUID, uuid.UUID, bool) {
	if claims == nil {
		return uuid.Nil, uuid.Nil, false
	}
	userID, userErr := uuid.Parse(claims.Subject)
	sessionID, sessionErr := uuid.Parse(claims.SessionID)
	return userID, sessionID, userErr == nil && sessionErr == nil
}

func refreshTokenHash(raw string) string {
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

func legacyRefreshSessionID(raw string) uuid.UUID {
	sum := sha256.Sum256([]byte("vade-legacy-refresh-session:" + raw))
	var id uuid.UUID
	copy(id[:], sum[:16])
	id[6] = (id[6] & 0x0f) | 0x40
	id[8] = (id[8] & 0x3f) | 0x80
	return id
}

func nullableSessionMetadata(value string, max int) any {
	value = strings.TrimSpace(value)
	if value == "" {
		return nil
	}
	if len(value) > max {
		value = value[:max]
	}
	return value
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
