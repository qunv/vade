package local

import (
	"errors"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v4"
	"github.com/google/uuid"
	"vade.dev/core/auth/model"
)

type TokenManager struct {
	secret []byte
}

type tokenClaims struct {
	Type      string `json:"typ"`
	SessionID string `json:"sid,omitempty"`
	jwt.RegisteredClaims
}

func NewTokenManager(secret string) *TokenManager { return &TokenManager{secret: []byte(secret)} }

func (m *TokenManager) Issue(userID, sessionID uuid.UUID, tokenType model.TokenType, issuedAt, expiresAt time.Time) (string, error) {
	claims := tokenClaims{
		Type: string(tokenType), SessionID: sessionID.String(),
		RegisteredClaims: jwt.RegisteredClaims{
			ID: uuid.NewString(), Subject: userID.String(),
			IssuedAt: jwt.NewNumericDate(issuedAt.UTC()), ExpiresAt: jwt.NewNumericDate(expiresAt.UTC()),
		},
	}
	return jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(m.secret)
}

func (m *TokenManager) Parse(raw string, wantType model.TokenType) (model.TokenClaims, error) {
	if raw == "" {
		return model.TokenClaims{}, errors.New("missing token")
	}
	claims := &tokenClaims{}
	token, err := jwt.ParseWithClaims(raw, claims, func(token *jwt.Token) (any, error) {
		if token.Method.Alg() != jwt.SigningMethodHS256.Alg() {
			return nil, errors.New("unexpected signing method")
		}
		return m.secret, nil
	})
	if err != nil || !token.Valid || claims.Type != string(wantType) || strings.TrimSpace(claims.Subject) == "" {
		return model.TokenClaims{}, errors.New("invalid token")
	}
	userID, err := uuid.Parse(claims.Subject)
	if err != nil {
		return model.TokenClaims{}, errors.New("invalid token subject")
	}
	parsed := model.TokenClaims{ID: claims.ID, UserID: userID, SessionIDRaw: claims.SessionID}
	if claims.ExpiresAt != nil {
		parsed.ExpiresAt = claims.ExpiresAt.Time.UTC()
	}
	if sessionID, err := uuid.Parse(claims.SessionID); err == nil {
		parsed.SessionID = sessionID
		parsed.HasSession = true
	}
	return parsed, nil
}
