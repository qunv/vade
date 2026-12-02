package model

import (
	"time"

	"github.com/google/uuid"
)

type TokenType string

const (
	TokenAccess  TokenType = "access"
	TokenRefresh TokenType = "refresh"
)

type User struct {
	ID           uuid.UUID
	Email        string
	DisplayName  string
	PasswordHash string
}

type Session struct {
	ID               uuid.UUID
	UserID           uuid.UUID
	ClientKey        *string
	ClientType       *string
	UserAgent        *string
	RefreshTokenHash string
	// PreviousRefreshTokenHash and RotatedAt identify the token replaced by the
	// last rotation, which stays usable for a short grace window (see Config).
	PreviousRefreshTokenHash *string
	RotatedAt                *time.Time
	RotationCount            int
	CreatedAt                time.Time
	LastUsedAt               time.Time
	ExpiresAt                time.Time
	RevokedAt                *time.Time
	RevokeReason             *string
	UserActive               bool
}

type SessionMetadata struct {
	ClientKey  *string
	ClientType *string
	UserAgent  *string
}

type SessionResult struct {
	AccessToken      string
	RefreshToken     string
	SessionID        uuid.UUID
	RefreshExpiresAt time.Time
	User             User
}

type TokenClaims struct {
	ID           string
	UserID       uuid.UUID
	SessionID    uuid.UUID
	SessionIDRaw string
	HasSession   bool
	ExpiresAt    time.Time
}

type RefreshSessionCommand struct {
	UserID          uuid.UUID
	SessionID       uuid.UUID
	CurrentHash     string
	Legacy          bool
	LegacyExpiresAt time.Time
	LegacyUserAgent *string
	Now             time.Time
	// ReuseGrace accepts the immediately previous refresh token for this long
	// after a rotation, so a response lost in transit (reload, tab closed,
	// network drop) does not look like token theft. Zero disables it.
	ReuseGrace time.Duration
}

type OAuthAttempt struct {
	ID                uuid.UUID
	Provider          string
	StateHash         string
	CodeVerifier      string
	Nonce             string
	ClientRedirectURI string
	ExchangeChallenge string
	SetupSessionID    *uuid.UUID
	CreatedAt         time.Time
	ExpiresAt         time.Time
	UsedAt            *time.Time
}

type ProviderIdentity struct {
	Provider      string
	Subject       string
	Email         string
	EmailVerified bool
	DisplayName   string
	AuthTime      time.Time
}

// WebHandoffCode is a single-use code that lets a signed-in extension session open
// the web app already signed in. It is bound to the extension session that minted
// it, so revoking that session also invalidates any unused code.
type WebHandoffCode struct {
	CodeHash        string
	UserID          uuid.UUID
	SourceSessionID uuid.UUID
	CreatedAt       time.Time
	ExpiresAt       time.Time
	UsedAt          *time.Time
}

type SSOExchangeCode struct {
	CodeHash          string
	UserID            uuid.UUID
	Provider          string
	Audience          string
	ExchangeChallenge string
	SetupSessionID    *uuid.UUID
	CreatedAt         time.Time
	ExpiresAt         time.Time
	UsedAt            *time.Time
}

const (
	SSOAudienceWeb       = "web"
	SSOAudienceExtension = "extension"
	SSOAudiencePassword  = "password"
)
