package repo

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/auth/model"
)

var (
	ErrDuplicateEmail    = errors.New("auth email already exists")
	ErrInvalidSession    = errors.New("invalid auth session")
	ErrRefreshReuse      = errors.New("refresh token reuse detected")
	ErrSessionNotFound   = errors.New("auth session not found")
	ErrInvalidSSOAttempt = errors.New("invalid sso attempt")
	ErrSSOLinkConflict   = errors.New("sso identity link conflict")
	ErrInvalidHandoff    = errors.New("invalid web handoff code")
	ErrPasswordProof     = errors.New("invalid password setup proof")
)

type Repository interface {
	CreateLocalUser(ctx context.Context, email, displayName, passwordHash string) (model.User, error)
	FindLocalUserByEmail(ctx context.Context, email string) (model.User, bool, error)
	HasPassword(ctx context.Context, userID uuid.UUID) (bool, error)
	GetPasswordHash(ctx context.Context, userID uuid.UUID) (string, bool, error)
	CreatePasswordIfMissing(ctx context.Context, userID, sessionID uuid.UUID, passwordHash, codeHash, challenge string, now time.Time) (bool, error)
	UpdatePasswordIfCurrent(ctx context.Context, userID uuid.UUID, currentHash, newHash string) (bool, error)
	CreateSession(ctx context.Context, session model.Session) error
	RotateRefreshSession(ctx context.Context, command model.RefreshSessionCommand, replacementHash func(model.Session) (string, error)) (model.Session, error)
	RevokeSession(ctx context.Context, userID, sessionID uuid.UUID, now time.Time, reason string) error
	RevokeLegacySession(ctx context.Context, session model.Session, now time.Time, reason string) error
	RevokeAllSessions(ctx context.Context, userID uuid.UUID, now time.Time, reason string) error
	ListSessions(ctx context.Context, userID uuid.UUID, limit int) ([]model.Session, error)
	RevokeUserSession(ctx context.Context, userID, sessionID uuid.UUID, now time.Time, reason string) (bool, error)
	FindActiveUser(ctx context.Context, userID uuid.UUID) (model.User, bool, error)
	ActiveSessionUser(ctx context.Context, sessionID uuid.UUID, now time.Time) (uuid.UUID, error)

	DeleteExpiredSSO(ctx context.Context, before time.Time) error
	CreateOAuthAttempt(ctx context.Context, attempt model.OAuthAttempt) error
	ConsumeOAuthAttempt(ctx context.Context, provider, stateHash string, now time.Time) (model.OAuthAttempt, error)
	FindUserByProviderSubject(ctx context.Context, provider, subject string) (model.User, bool, error)
	CreateProviderIdentity(ctx context.Context, identity model.ProviderIdentity) (model.User, error)
	CreateSSOExchangeCode(ctx context.Context, code model.SSOExchangeCode) error
	ConsumeSSOExchangeCode(ctx context.Context, codeHash, audience, challenge string, now time.Time) (model.User, error)

	CreateWebHandoffCode(ctx context.Context, code model.WebHandoffCode) error
	// ConsumeWebHandoffCode marks the code used and returns its user only while the
	// code is unexpired and its source session is still active.
	ConsumeWebHandoffCode(ctx context.Context, codeHash string, now time.Time) (model.User, error)
}
