package app

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"net/mail"
	"strings"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/auth/model"
	authrepo "vade.dev/core/auth/repo"
)

var (
	ErrDuplicateEmail         = errors.New("email already exists")
	ErrInvalidCredentials     = errors.New("invalid email or password")
	ErrInvalidRefreshToken    = errors.New("invalid refresh token")
	ErrInvalidAccessToken     = errors.New("invalid access token")
	ErrInvalidSSOAttempt      = errors.New("invalid sso attempt")
	ErrVerifiedEmailNeeded    = errors.New("verified provider email is required")
	ErrSSOLinkConflict        = errors.New("provider identity is linked elsewhere")
	ErrInvalidPassword        = errors.New("invalid password")
	ErrPasswordAlreadySet     = errors.New("password already set")
	ErrPasswordNotSet         = errors.New("password not set")
	ErrInvalidCurrentPassword = errors.New("invalid current password")
	ErrPasswordProof          = authrepo.ErrPasswordProof
	ErrInvalidHandoff         = errors.New("invalid web handoff code")
	ErrUserNotFound           = errors.New("user not found")
)

// DefaultRefreshReuseGrace matches common identity-provider practice (e.g. a
// 30-second refresh-token grace period): long enough to absorb a lost response,
// short enough that a stolen superseded token is still caught as reuse.
const DefaultRefreshReuseGrace = 30 * time.Second

type Config struct {
	AccessTTL  time.Duration
	RefreshTTL time.Duration
	// RefreshReuseGrace: see model.RefreshSessionCommand.ReuseGrace.
	RefreshReuseGrace time.Duration
}

type Service struct {
	repository authrepo.Repository
	passwords  PasswordHasher
	tokens     TokenManager
	config     Config
}

func NewService(repository authrepo.Repository, passwords PasswordHasher, tokens TokenManager, config Config) *Service {
	return &Service{repository: repository, passwords: passwords, tokens: tokens, config: config}
}

func (s *Service) SignUp(ctx context.Context, displayName, email, password string) (model.User, error) {
	hash, err := s.passwords.Hash(password)
	if err != nil {
		return model.User{}, err
	}
	email = strings.ToLower(strings.TrimSpace(email))
	displayName = strings.TrimSpace(displayName)
	user, err := s.repository.CreateLocalUser(ctx, email, displayName, hash)
	if errors.Is(err, authrepo.ErrDuplicateEmail) {
		return model.User{}, ErrDuplicateEmail
	}
	return user, err
}

func (s *Service) SignIn(ctx context.Context, email, password, clientKey, clientType, userAgent string) (model.SessionResult, error) {
	user, found, err := s.repository.FindLocalUserByEmail(ctx, strings.TrimSpace(email))
	if err != nil || !found || !s.passwords.Verify(user.PasswordHash, password) {
		return model.SessionResult{}, ErrInvalidCredentials
	}
	return s.CreateSession(ctx, user, clientKey, clientType, userAgent)
}

func (s *Service) HasPassword(ctx context.Context, userID uuid.UUID) (bool, error) {
	if userID == uuid.Nil {
		return false, ErrInvalidAccessToken
	}
	return s.repository.HasPassword(ctx, userID)
}

func (s *Service) CreatePassword(ctx context.Context, userID, sessionID uuid.UUID, password, codeHash, challenge string) error {
	if userID == uuid.Nil {
		return ErrInvalidAccessToken
	}
	if !validPasswordLength(password) {
		return ErrInvalidPassword
	}
	if sessionID == uuid.Nil || codeHash == "" || challenge == "" {
		return ErrPasswordProof
	}
	hasPassword, err := s.repository.HasPassword(ctx, userID)
	if err != nil {
		return err
	}
	if hasPassword {
		return ErrPasswordAlreadySet
	}
	hash, err := s.passwords.Hash(password)
	if err != nil {
		return err
	}
	created, err := s.repository.CreatePasswordIfMissing(ctx, userID, sessionID, hash, codeHash, challenge, time.Now().UTC())
	if err != nil {
		return err
	}
	if !created {
		return ErrPasswordAlreadySet
	}
	return nil
}

func (s *Service) ChangePassword(ctx context.Context, userID uuid.UUID, currentPassword, newPassword string) error {
	if userID == uuid.Nil {
		return ErrInvalidAccessToken
	}
	if !validPasswordLength(currentPassword) || !validPasswordLength(newPassword) {
		return ErrInvalidPassword
	}
	currentHash, found, err := s.repository.GetPasswordHash(ctx, userID)
	if err != nil {
		return err
	}
	if !found {
		return ErrPasswordNotSet
	}
	if !s.passwords.Verify(currentHash, currentPassword) {
		return ErrInvalidCurrentPassword
	}
	newHash, err := s.passwords.Hash(newPassword)
	if err != nil {
		return err
	}
	updated, err := s.repository.UpdatePasswordIfCurrent(ctx, userID, currentHash, newHash)
	if err != nil {
		return err
	}
	if !updated {
		return ErrInvalidCurrentPassword
	}
	return nil
}

func validPasswordLength(password string) bool {
	length := len([]byte(password))
	return length >= 6 && length <= 72
}

func (s *Service) CreateSession(ctx context.Context, user model.User, clientKeyValue, clientTypeValue, userAgentValue string) (model.SessionResult, error) {
	now := time.Now().UTC()
	sessionID := uuid.New()
	expiresAt := now.Add(s.config.RefreshTTL)
	access, err := s.tokens.Issue(user.ID, sessionID, model.TokenAccess, now, now.Add(s.config.AccessTTL))
	if err != nil {
		return model.SessionResult{}, err
	}
	refresh, err := s.tokens.Issue(user.ID, sessionID, model.TokenRefresh, now, expiresAt)
	if err != nil {
		return model.SessionResult{}, err
	}
	metadata := sessionMetadata(clientKeyValue, clientTypeValue, userAgentValue)
	if err := s.repository.CreateSession(ctx, model.Session{
		ID: sessionID, UserID: user.ID,
		ClientKey: metadata.ClientKey, ClientType: metadata.ClientType, UserAgent: metadata.UserAgent,
		RefreshTokenHash: refreshTokenHash(refresh), CreatedAt: now, LastUsedAt: now, ExpiresAt: expiresAt,
	}); err != nil {
		return model.SessionResult{}, err
	}
	return model.SessionResult{
		AccessToken: access, RefreshToken: refresh, SessionID: sessionID,
		RefreshExpiresAt: expiresAt, User: user,
	}, nil
}

func (s *Service) Refresh(ctx context.Context, raw, userAgentValue string) (model.SessionResult, error) {
	claims, err := s.tokens.Parse(raw, model.TokenRefresh)
	if err != nil || claims.UserID == uuid.Nil {
		return model.SessionResult{}, ErrInvalidRefreshToken
	}
	if strings.TrimSpace(claims.SessionIDRaw) != "" && !claims.HasSession {
		return model.SessionResult{}, ErrInvalidRefreshToken
	}
	legacy := !claims.HasSession
	sessionID := claims.SessionID
	if legacy {
		if claims.ExpiresAt.IsZero() {
			return model.SessionResult{}, ErrInvalidRefreshToken
		}
		sessionID = legacyRefreshSessionID(raw)
	}
	now := time.Now().UTC()
	command := model.RefreshSessionCommand{
		UserID: claims.UserID, SessionID: sessionID, CurrentHash: refreshTokenHash(raw),
		Legacy: legacy, LegacyExpiresAt: claims.ExpiresAt.UTC(), LegacyUserAgent: nullableMetadata(userAgentValue, 512), Now: now,
		ReuseGrace: s.config.RefreshReuseGrace,
	}
	var access, rotatedRefresh string
	session, err := s.repository.RotateRefreshSession(ctx, command, func(session model.Session) (string, error) {
		access, err = s.tokens.Issue(claims.UserID, sessionID, model.TokenAccess, now, now.Add(s.config.AccessTTL))
		if err != nil {
			return "", err
		}
		rotatedRefresh, err = s.tokens.Issue(claims.UserID, sessionID, model.TokenRefresh, now, session.ExpiresAt.UTC())
		if err != nil {
			return "", err
		}
		return refreshTokenHash(rotatedRefresh), nil
	})
	if errors.Is(err, authrepo.ErrInvalidSession) || errors.Is(err, authrepo.ErrRefreshReuse) {
		return model.SessionResult{}, ErrInvalidRefreshToken
	}
	if err != nil {
		return model.SessionResult{}, err
	}
	return model.SessionResult{
		AccessToken: access, RefreshToken: rotatedRefresh, SessionID: sessionID,
		RefreshExpiresAt: session.ExpiresAt.UTC(), User: model.User{ID: claims.UserID},
	}, nil
}

// ActiveUser loads the profile of an active account, e.g. to restore a web
// session after a refresh. Deactivated or deleted accounts return ErrUserNotFound.
func (s *Service) ActiveUser(ctx context.Context, userID uuid.UUID) (model.User, error) {
	user, found, err := s.repository.FindActiveUser(ctx, userID)
	if err != nil {
		return model.User{}, err
	}
	if !found {
		return model.User{}, ErrUserNotFound
	}
	return user, nil
}

// Logout intentionally remains best-effort so an invalid/already-expired refresh token is idempotently signed out client-side.
func (s *Service) Logout(ctx context.Context, raw, userAgentValue string) {
	claims, err := s.tokens.Parse(raw, model.TokenRefresh)
	if err != nil || claims.UserID == uuid.Nil {
		return
	}
	now := time.Now().UTC()
	if claims.HasSession {
		_ = s.repository.RevokeSession(ctx, claims.UserID, claims.SessionID, now, "LOGOUT")
		return
	}
	if claims.ExpiresAt.IsZero() || !now.Before(claims.ExpiresAt) {
		return
	}
	_ = s.repository.RevokeLegacySession(ctx, model.Session{
		ID: legacyRefreshSessionID(raw), UserID: claims.UserID, ClientType: stringPtr("LEGACY_UPGRADE"),
		UserAgent: nullableMetadata(userAgentValue, 512), RefreshTokenHash: refreshTokenHash(raw),
		CreatedAt: now, LastUsedAt: now, ExpiresAt: claims.ExpiresAt.UTC(),
	}, now, "LOGOUT")
}

func (s *Service) AuthenticateAccess(ctx context.Context, raw string) (uuid.UUID, uuid.UUID, error) {
	claims, err := s.tokens.Parse(raw, model.TokenAccess)
	if err != nil || claims.UserID == uuid.Nil || claims.SessionID == uuid.Nil || claims.ExpiresAt.IsZero() {
		return uuid.Nil, uuid.Nil, ErrInvalidAccessToken
	}
	userID, err := s.repository.ActiveSessionUser(ctx, claims.SessionID, time.Now().UTC())
	if err != nil {
		return uuid.Nil, uuid.Nil, err
	}
	if userID != claims.UserID {
		return uuid.Nil, uuid.Nil, ErrInvalidAccessToken
	}
	return claims.UserID, claims.SessionID, nil
}

func (s *Service) LogoutAll(ctx context.Context, userID uuid.UUID) error {
	return s.repository.RevokeAllSessions(ctx, userID, time.Now().UTC(), "LOGOUT_ALL")
}

func (s *Service) Sessions(ctx context.Context, userID uuid.UUID) ([]model.Session, error) {
	return s.repository.ListSessions(ctx, userID, 100)
}

func (s *Service) RevokeSession(ctx context.Context, userID, sessionID uuid.UUID) (bool, error) {
	return s.repository.RevokeUserSession(ctx, userID, sessionID, time.Now().UTC(), "USER_REVOKED")
}

func (s *Service) DeleteExpiredSSO(ctx context.Context, before time.Time) error {
	return s.repository.DeleteExpiredSSO(ctx, before)
}

func (s *Service) CreateOAuthAttempt(ctx context.Context, attempt model.OAuthAttempt) error {
	return s.repository.CreateOAuthAttempt(ctx, attempt)
}

func (s *Service) ConsumeOAuthAttempt(ctx context.Context, provider, stateHash string, now time.Time) (model.OAuthAttempt, error) {
	attempt, err := s.repository.ConsumeOAuthAttempt(ctx, provider, stateHash, now)
	if errors.Is(err, authrepo.ErrInvalidSSOAttempt) {
		return model.OAuthAttempt{}, ErrInvalidSSOAttempt
	}
	return attempt, err
}

func (s *Service) ResolveProviderIdentity(ctx context.Context, identity model.ProviderIdentity) (model.User, error) {
	user, found, err := s.repository.FindUserByProviderSubject(ctx, identity.Provider, identity.Subject)
	if err != nil {
		return model.User{}, err
	}
	if found {
		return user, nil
	}
	identity.Email = strings.ToLower(strings.TrimSpace(identity.Email))
	if !identity.EmailVerified || !validEmail(identity.Email) {
		return model.User{}, ErrVerifiedEmailNeeded
	}
	identity.DisplayName = safeDisplayName(identity.DisplayName, identity.Email)
	user, err = s.repository.CreateProviderIdentity(ctx, identity)
	if errors.Is(err, authrepo.ErrSSOLinkConflict) {
		return model.User{}, ErrSSOLinkConflict
	}
	return user, err
}

func (s *Service) FindProviderUser(ctx context.Context, provider, subject string) (model.User, error) {
	user, found, err := s.repository.FindUserByProviderSubject(ctx, provider, subject)
	if err == nil && !found {
		err = ErrSSOLinkConflict
	}
	return user, err
}

func (s *Service) ActiveSessionUser(ctx context.Context, sessionID uuid.UUID) (uuid.UUID, error) {
	return s.repository.ActiveSessionUser(ctx, sessionID, time.Now().UTC())
}

func (s *Service) CreateSSOExchangeCode(ctx context.Context, code model.SSOExchangeCode) error {
	return s.repository.CreateSSOExchangeCode(ctx, code)
}

func (s *Service) CreateWebHandoffCode(ctx context.Context, code model.WebHandoffCode) error {
	if code.UserID == uuid.Nil || code.SourceSessionID == uuid.Nil {
		return ErrInvalidHandoff
	}
	return s.repository.CreateWebHandoffCode(ctx, code)
}

func (s *Service) ConsumeWebHandoffCode(ctx context.Context, codeHash string, now time.Time) (model.User, error) {
	user, err := s.repository.ConsumeWebHandoffCode(ctx, codeHash, now)
	if errors.Is(err, authrepo.ErrInvalidHandoff) {
		return model.User{}, ErrInvalidHandoff
	}
	return user, err
}

func (s *Service) ConsumeSSOExchangeCode(ctx context.Context, codeHash, audience, challenge string, now time.Time) (model.User, error) {
	user, err := s.repository.ConsumeSSOExchangeCode(ctx, codeHash, audience, challenge, now)
	if errors.Is(err, authrepo.ErrInvalidSSOAttempt) {
		return model.User{}, ErrInvalidSSOAttempt
	}
	return user, err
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

func constantHashEqual(left, right string) bool {
	return len(left) == len(right) && subtle.ConstantTimeCompare([]byte(left), []byte(right)) == 1
}

func sessionMetadata(clientKey, clientType, userAgent string) model.SessionMetadata {
	return model.SessionMetadata{
		ClientKey:  nullableMetadata(clientKey, 256),
		ClientType: nullableMetadata(strings.ToUpper(clientType), 40),
		UserAgent:  nullableMetadata(userAgent, 512),
	}
}

func nullableMetadata(value string, max int) *string {
	value = strings.TrimSpace(value)
	if value == "" {
		return nil
	}
	if len(value) > max {
		value = value[:max]
	}
	return &value
}

func stringPtr(value string) *string { return &value }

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

func validEmail(value string) bool {
	value = strings.TrimSpace(value)
	if value == "" || len(value) > 320 {
		return false
	}
	parsed, err := mail.ParseAddress(value)
	return err == nil && strings.EqualFold(parsed.Address, value)
}
