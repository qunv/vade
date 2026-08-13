package app

import (
	"time"

	"github.com/google/uuid"
	"vade.dev/core/auth/model"
)

type PasswordHasher interface {
	Hash(password string) (string, error)
	Verify(passwordHash, password string) bool
}

type TokenManager interface {
	Issue(userID, sessionID uuid.UUID, tokenType model.TokenType, issuedAt, expiresAt time.Time) (string, error)
	Parse(raw string, wantType model.TokenType) (model.TokenClaims, error)
}
