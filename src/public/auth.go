package main

import (
	"errors"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v4"
	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
)

const (
	tokenAccess  = "access"
	tokenRefresh = "refresh"
)

type authUser struct {
	ID           uuid.UUID
	Email        string
	DisplayName  string
	PasswordHash string
}

type tokenClaims struct {
	Type string `json:"typ"`
	jwt.RegisteredClaims
}

type signupRequest struct {
	DisplayName string `json:"display_name" binding:"required,max=256"`
	Email       string `json:"email" binding:"required,email,max=320"`
	Password    string `json:"password" binding:"required,min=6,max=72"`
}

type signinRequest struct {
	Email    string `json:"email" binding:"required,email,max=320"`
	Password string `json:"password" binding:"required,max=72"`
	IDFA     string `json:"idfa"`
}

type authAPI struct {
	db         *gorm.DB
	secret     []byte
	accessTTL  time.Duration
	refreshTTL time.Duration
}

func newAuthAPI(db *gorm.DB, cfg Config) *authAPI {
	return &authAPI{db: db, secret: []byte(cfg.App.Auth.JWTSecret), accessTTL: time.Duration(cfg.App.Auth.AccessTokenTTLMinutes) * time.Minute, refreshTTL: time.Duration(cfg.App.Auth.RefreshTokenTTLMinutes) * time.Minute}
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
	var created struct{ ID uuid.UUID }
	err = a.db.WithContext(c).Raw(`INSERT INTO auth.users (email, display_name, password_hash) VALUES (?, ?, ?) RETURNING id`, strings.ToLower(strings.TrimSpace(req.Email)), strings.TrimSpace(req.DisplayName), string(hash)).Scan(&created).Error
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
	result := a.db.WithContext(c).Raw(`SELECT id, email, display_name, password_hash FROM auth.users WHERE lower(email)=lower(?) AND active=true LIMIT 1`, strings.TrimSpace(req.Email)).Scan(&user)
	if result.Error != nil || result.RowsAffected == 0 || bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(req.Password)) != nil {
		writeError(c, 401, "Invalid email or password")
		return
	}
	access, err := a.issue(user.ID, tokenAccess, a.accessTTL)
	if err != nil {
		writeError(c, 500, "Could not create access token")
		return
	}
	refresh, err := a.issue(user.ID, tokenRefresh, a.refreshTTL)
	if err != nil {
		writeError(c, 500, "Could not create refresh token")
		return
	}
	writeOK(c, gin.H{"access_token": access, "refresh_token": refresh, "user": gin.H{"id": user.ID.String(), "display_name": user.DisplayName}})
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
	access, err := a.issue(userID, tokenAccess, a.accessTTL)
	if err != nil {
		writeError(c, 500, "Could not create access token")
		return
	}
	writeOK(c, gin.H{"access_token": access})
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
		c.Next()
	}
}

func (a *authAPI) issue(userID uuid.UUID, tokenType string, ttl time.Duration) (string, error) {
	now := time.Now().UTC()
	claims := tokenClaims{Type: tokenType, RegisteredClaims: jwt.RegisteredClaims{Subject: userID.String(), IssuedAt: jwt.NewNumericDate(now), ExpiresAt: jwt.NewNumericDate(now.Add(ttl))}}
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
	if err != nil || !token.Valid || claims.Type != wantType {
		return nil, errors.New("invalid token")
	}
	return claims, nil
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
