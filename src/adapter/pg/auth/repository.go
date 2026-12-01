package auth

import (
	"context"
	"crypto/subtle"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"vade.dev/core/auth/model"
	authrepo "vade.dev/core/auth/repo"
)

type Repository struct {
	db *gorm.DB
}

func NewRepository(db *gorm.DB) *Repository { return &Repository{db: db} }

func (r *Repository) CreateLocalUser(ctx context.Context, email, displayName, passwordHash string) (model.User, error) {
	var user model.User
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var created struct{ ID uuid.UUID }
		if err := tx.Raw(`INSERT INTO auth.users (email,display_name,password_hash) VALUES (?,?,?) RETURNING id`, email, displayName, passwordHash).Scan(&created).Error; err != nil {
			if isDuplicate(err) {
				return authrepo.ErrDuplicateEmail
			}
			return err
		}
		if err := tx.Exec(`INSERT INTO auth.email (user_id,address,"primary",status) VALUES (?,?,true,'PENDING')`, created.ID, email).Error; err != nil {
			if isDuplicate(err) {
				return authrepo.ErrDuplicateEmail
			}
			return err
		}
		if err := tx.Exec(`INSERT INTO auth.password (user_id,active,bcrypt_hash) VALUES (?,true,?)`, created.ID, passwordHash).Error; err != nil {
			return err
		}
		user = model.User{ID: created.ID, Email: email, DisplayName: displayName, PasswordHash: passwordHash}
		return nil
	})
	return user, err
}

func (r *Repository) FindLocalUserByEmail(ctx context.Context, email string) (model.User, bool, error) {
	var user model.User
	result := r.db.WithContext(ctx).Raw(`
		SELECT u.id,e.address AS email,u.display_name,p.bcrypt_hash AS password_hash
		FROM auth.users u
		JOIN auth.email e ON e.user_id=u.id AND e.deleted=false
		JOIN auth.password p ON p.user_id=u.id AND p.active=true
		WHERE lower(e.address)=lower(?) AND u.active AND NOT u.ownership_review_required
		ORDER BY e."primary" DESC,e.created_at ASC LIMIT 1`, email).Scan(&user)
	return user, result.RowsAffected > 0, result.Error
}

func (r *Repository) HasPassword(ctx context.Context, userID uuid.UUID) (bool, error) {
	_, found, err := r.GetPasswordHash(ctx, userID)
	return found, err
}

func (r *Repository) GetPasswordHash(ctx context.Context, userID uuid.UUID) (string, bool, error) {
	var record struct{ PasswordHash string }
	result := r.db.WithContext(ctx).Raw(`
		SELECT p.bcrypt_hash AS password_hash
		FROM auth.password p
		JOIN auth.users u ON u.id=p.user_id
		WHERE p.user_id=? AND p.active AND u.active AND NOT u.ownership_review_required
		LIMIT 1`, userID).Scan(&record)
	return record.PasswordHash, result.RowsAffected > 0, result.Error
}

func (r *Repository) CreatePasswordIfMissing(ctx context.Context, userID, sessionID uuid.UUID, passwordHash, codeHash, challenge string, now time.Time) (bool, error) {
	created := false
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var user struct {
			ID     uuid.UUID
			Active bool
		}
		result := tx.Raw(`SELECT id,(active AND NOT ownership_review_required) AS active FROM auth.users WHERE id=? FOR UPDATE`, userID).Scan(&user)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 || !user.Active {
			return nil
		}
		var existing struct{ ID uuid.UUID }
		result = tx.Raw(`SELECT id FROM auth.password WHERE user_id=? AND active=true LIMIT 1`, userID).Scan(&existing)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected > 0 {
			return nil
		}
		var activeSession struct{ ID uuid.UUID }
		result = tx.Raw(`
			SELECT id FROM auth.sessions WHERE id=? AND user_id=? AND revoked_at IS NULL AND expires_at>?
			FOR SHARE`, sessionID, userID, now).Scan(&activeSession)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return authrepo.ErrPasswordProof
		}
		result = tx.Exec(`
			UPDATE auth.sso_exchange_codes SET used_at=?
			WHERE code_hash=? AND audience=? AND exchange_challenge=? AND setup_session_id=? AND user_id=?
			  AND expires_at>? AND used_at IS NULL`, now, codeHash, model.SSOAudiencePassword, challenge, sessionID, userID, now)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return authrepo.ErrPasswordProof
		}
		if err := tx.Exec(`INSERT INTO auth.password(user_id,active,bcrypt_hash) VALUES (?,true,?)`, userID, passwordHash).Error; err != nil {
			return err
		}
		if err := tx.Exec(`UPDATE auth.users SET password_hash=?,updated_at=? WHERE id=?`, passwordHash, time.Now().UTC(), userID).Error; err != nil {
			return err
		}
		created = true
		return nil
	})
	return created, err
}

func (r *Repository) UpdatePasswordIfCurrent(ctx context.Context, userID uuid.UUID, currentHash, newHash string) (bool, error) {
	updated := false
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		result := tx.Exec(`
			UPDATE auth.password
			SET bcrypt_hash=?
			WHERE user_id=? AND active=true AND bcrypt_hash=?`, newHash, userID, currentHash)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return nil
		}
		if err := tx.Exec(`UPDATE auth.users SET password_hash=?,updated_at=? WHERE id=? AND active=true`, newHash, time.Now().UTC(), userID).Error; err != nil {
			return err
		}
		updated = true
		return nil
	})
	return updated, err
}

func (r *Repository) CreateSession(ctx context.Context, session model.Session) error {
	return r.db.WithContext(ctx).Exec(`
		INSERT INTO auth.sessions
			(id,user_id,client_key,client_type,user_agent,refresh_token_hash,created_at,last_used_at,expires_at)
		VALUES (?,?,?,?,?,?,?,?,?)`,
		session.ID, session.UserID, session.ClientKey, session.ClientType, session.UserAgent,
		session.RefreshTokenHash, session.CreatedAt, session.LastUsedAt, session.ExpiresAt,
	).Error
}

func (r *Repository) ActiveSessionUser(ctx context.Context, sessionID uuid.UUID, now time.Time) (uuid.UUID, error) {
	var session struct{ UserID uuid.UUID }
	err := r.db.WithContext(ctx).Raw(`
		SELECT s.user_id FROM auth.sessions s JOIN auth.users u ON u.id=s.user_id
		WHERE s.id=? AND s.revoked_at IS NULL AND s.expires_at>? AND u.active AND NOT u.ownership_review_required`, sessionID, now).Scan(&session).Error
	return session.UserID, err
}

func (r *Repository) RotateRefreshSession(ctx context.Context, command model.RefreshSessionCommand, replacementHash func(model.Session) (string, error)) (model.Session, error) {
	var session model.Session
	reuseDetected := false
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if command.Legacy {
			if command.LegacyExpiresAt.IsZero() || !command.Now.Before(command.LegacyExpiresAt) {
				return authrepo.ErrInvalidSession
			}
			if err := tx.Exec(`
				INSERT INTO auth.sessions (id,user_id,client_type,user_agent,refresh_token_hash,created_at,last_used_at,expires_at)
				SELECT ?,u.id,?,?,?,?,?,? FROM auth.users u WHERE u.id=? AND u.active AND NOT u.ownership_review_required
				ON CONFLICT (id) DO NOTHING`,
				command.SessionID, "LEGACY_UPGRADE", command.LegacyUserAgent,
				command.CurrentHash, command.Now, command.Now, command.LegacyExpiresAt, command.UserID,
			).Error; err != nil {
				return err
			}
		}
		result := tx.Raw(`
			SELECT s.id,s.user_id,s.client_key,s.client_type,s.user_agent,s.refresh_token_hash,
			       s.previous_refresh_token_hash,s.rotated_at,s.rotation_count,s.created_at,s.last_used_at,s.expires_at,s.revoked_at,s.revoke_reason,
			       (u.active AND NOT u.ownership_review_required) AS user_active
			FROM auth.sessions s
			JOIN auth.users u ON u.id=s.user_id
			WHERE s.id=? AND s.user_id=?
			FOR UPDATE OF s`, command.SessionID, command.UserID).Scan(&session)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 || session.RevokedAt != nil || !session.UserActive || !command.Now.Before(session.ExpiresAt) {
			return authrepo.ErrInvalidSession
		}
		if !constantHashEqual(command.CurrentHash, session.RefreshTokenHash) && !withinReuseGrace(command, session) {
			reuseDetected = true
			return tx.Exec(`UPDATE auth.sessions SET revoked_at=?, revoke_reason='REFRESH_REUSE' WHERE id=? AND revoked_at IS NULL`, command.Now, command.SessionID).Error
		}
		rotatedHash, err := replacementHash(session)
		if err != nil {
			return err
		}
		replaced := session.RefreshTokenHash
		if err := tx.Exec(`
			UPDATE auth.sessions
			SET refresh_token_hash=?, previous_refresh_token_hash=?, rotated_at=?, last_used_at=?, rotation_count=rotation_count+1
			WHERE id=?`, rotatedHash, replaced, command.Now, command.Now, command.SessionID).Error; err != nil {
			return err
		}
		session.PreviousRefreshTokenHash = &replaced
		session.RotatedAt = &command.Now
		session.RefreshTokenHash = rotatedHash
		session.LastUsedAt = command.Now
		session.RotationCount++
		return nil
	})
	if err != nil {
		return model.Session{}, err
	}
	if reuseDetected {
		return model.Session{}, authrepo.ErrRefreshReuse
	}
	return session, nil
}

func constantHashEqual(left, right string) bool {
	return len(left) == len(right) && subtle.ConstantTimeCompare([]byte(left), []byte(right)) == 1
}

// withinReuseGrace accepts the token replaced by the latest rotation, once more,
// shortly after that rotation. Older tokens, or reuse after the window, still
// count as theft and revoke the session. Legacy upgrades never get a grace.
func withinReuseGrace(command model.RefreshSessionCommand, session model.Session) bool {
	if command.Legacy || command.ReuseGrace <= 0 || session.PreviousRefreshTokenHash == nil || session.RotatedAt == nil {
		return false
	}
	return constantHashEqual(command.CurrentHash, *session.PreviousRefreshTokenHash) &&
		!command.Now.After(session.RotatedAt.Add(command.ReuseGrace))
}

func (r *Repository) RevokeSession(ctx context.Context, userID, sessionID uuid.UUID, now time.Time, reason string) error {
	return r.db.WithContext(ctx).Exec(`
		UPDATE auth.sessions SET revoked_at=COALESCE(revoked_at,?), revoke_reason=COALESCE(revoke_reason,?)
		WHERE id=? AND user_id=?`, now, reason, sessionID, userID).Error
}

func (r *Repository) RevokeLegacySession(ctx context.Context, session model.Session, now time.Time, reason string) error {
	return r.db.WithContext(ctx).Exec(`
		INSERT INTO auth.sessions (id,user_id,client_type,user_agent,refresh_token_hash,created_at,last_used_at,expires_at,revoked_at,revoke_reason)
		VALUES (?,?,?,?,?,?,?,?,?,?)
		ON CONFLICT (id) DO UPDATE SET revoked_at=COALESCE(auth.sessions.revoked_at,EXCLUDED.revoked_at), revoke_reason=COALESCE(auth.sessions.revoke_reason,EXCLUDED.revoke_reason)`,
		session.ID, session.UserID, session.ClientType, session.UserAgent, session.RefreshTokenHash,
		session.CreatedAt, session.LastUsedAt, session.ExpiresAt, now, reason,
	).Error
}

func (r *Repository) RevokeAllSessions(ctx context.Context, userID uuid.UUID, now time.Time, reason string) error {
	return r.db.WithContext(ctx).Exec(`
		UPDATE auth.sessions SET revoked_at=COALESCE(revoked_at,?), revoke_reason=COALESCE(revoke_reason,?)
		WHERE user_id=? AND revoked_at IS NULL`, now, reason, userID).Error
}

func (r *Repository) FindActiveUser(ctx context.Context, userID uuid.UUID) (model.User, bool, error) {
	var user model.User
	result := r.db.WithContext(ctx).Raw(activeUserQuery, userID).Scan(&user)
	if result.Error != nil {
		return model.User{}, false, result.Error
	}
	return user, result.RowsAffected > 0, nil
}

// activeUserQuery returns an active user with their primary (else oldest) live email.
const activeUserQuery = `
	SELECT u.id,e.address AS email,u.display_name
	FROM auth.users u JOIN auth.email e ON e.user_id=u.id AND e.deleted=false
	WHERE u.id=? AND u.active AND NOT u.ownership_review_required ORDER BY e."primary" DESC,e.created_at ASC LIMIT 1`

func (r *Repository) CreateWebHandoffCode(ctx context.Context, code model.WebHandoffCode) error {
	return r.db.WithContext(ctx).Exec(`
		INSERT INTO auth.web_handoff_codes(code_hash,user_id,source_session_id,created_at,expires_at)
		VALUES (?,?,?,?,?)`, code.CodeHash, code.UserID, code.SourceSessionID, code.CreatedAt, code.ExpiresAt).Error
}

func (r *Repository) ConsumeWebHandoffCode(ctx context.Context, codeHash string, now time.Time) (model.User, error) {
	var user model.User
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var record struct {
			UserID          uuid.UUID
			SourceSessionID uuid.UUID
			ExpiresAt       time.Time
			UsedAt          *time.Time
		}
		result := tx.Raw(`SELECT user_id,source_session_id,expires_at,used_at FROM auth.web_handoff_codes WHERE code_hash=? FOR UPDATE`, codeHash).Scan(&record)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 || record.UsedAt != nil || !now.Before(record.ExpiresAt) {
			return authrepo.ErrInvalidHandoff
		}
		var activeSessions int64
		if err := tx.Raw(`
			SELECT count(*) FROM auth.sessions
			WHERE id=? AND user_id=? AND revoked_at IS NULL AND expires_at > ?`, record.SourceSessionID, record.UserID, now).Scan(&activeSessions).Error; err != nil {
			return err
		}
		if activeSessions == 0 {
			return authrepo.ErrInvalidHandoff
		}
		result = tx.Raw(activeUserQuery, record.UserID).Scan(&user)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return authrepo.ErrInvalidHandoff
		}
		return tx.Exec(`UPDATE auth.web_handoff_codes SET used_at=? WHERE code_hash=?`, now, codeHash).Error
	})
	return user, err
}

func (r *Repository) ListSessions(ctx context.Context, userID uuid.UUID, limit int) ([]model.Session, error) {
	var sessions []model.Session
	err := r.db.WithContext(ctx).Raw(`
		SELECT id,user_id,client_key,client_type,user_agent,rotation_count,created_at,last_used_at,expires_at,revoked_at,revoke_reason
		FROM auth.sessions WHERE user_id=? ORDER BY created_at DESC,id DESC LIMIT ?`, userID, limit).Scan(&sessions).Error
	return sessions, err
}

func (r *Repository) RevokeUserSession(ctx context.Context, userID, sessionID uuid.UUID, now time.Time, reason string) (bool, error) {
	result := r.db.WithContext(ctx).Exec(`
		UPDATE auth.sessions SET revoked_at=COALESCE(revoked_at,?), revoke_reason=COALESCE(revoke_reason,?)
		WHERE id=? AND user_id=?`, now, reason, sessionID, userID)
	return result.RowsAffected > 0, result.Error
}

func (r *Repository) DeleteExpiredSSO(ctx context.Context, before time.Time) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Exec(`DELETE FROM auth.oauth_attempts WHERE expires_at < ?`, before).Error; err != nil {
			return err
		}
		if err := tx.Exec(`DELETE FROM auth.sso_exchange_codes WHERE expires_at < ?`, before).Error; err != nil {
			return err
		}
		return tx.Exec(`DELETE FROM auth.web_handoff_codes WHERE expires_at < ?`, before).Error
	})
}

func (r *Repository) CreateOAuthAttempt(ctx context.Context, attempt model.OAuthAttempt) error {
	return r.db.WithContext(ctx).Exec(`
		INSERT INTO auth.oauth_attempts(provider,state_hash,code_verifier,nonce,client_redirect_uri,exchange_challenge,setup_session_id,created_at,expires_at)
		VALUES (?,?,?,?,?,?,?,?,?)`, attempt.Provider, attempt.StateHash, attempt.CodeVerifier, attempt.Nonce,
		attempt.ClientRedirectURI, attempt.ExchangeChallenge, attempt.SetupSessionID, attempt.CreatedAt, attempt.ExpiresAt).Error
}

func (r *Repository) ConsumeOAuthAttempt(ctx context.Context, provider, stateHash string, now time.Time) (model.OAuthAttempt, error) {
	var attempt model.OAuthAttempt
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		result := tx.Raw(`
			SELECT id,provider,state_hash,code_verifier,nonce,client_redirect_uri,exchange_challenge,setup_session_id,created_at,expires_at,used_at
			FROM auth.oauth_attempts
			WHERE state_hash=? AND provider=?
			FOR UPDATE`, stateHash, provider).Scan(&attempt)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 || attempt.UsedAt != nil || !now.Before(attempt.ExpiresAt) {
			return authrepo.ErrInvalidSSOAttempt
		}
		return tx.Exec(`UPDATE auth.oauth_attempts SET used_at=? WHERE id=?`, now, attempt.ID).Error
	})
	return attempt, err
}

func (r *Repository) FindUserByProviderSubject(ctx context.Context, provider, subject string) (model.User, bool, error) {
	return loadUserByProviderSubject(r.db.WithContext(ctx), provider, subject)
}

func (r *Repository) CreateProviderIdentity(ctx context.Context, identity model.ProviderIdentity) (model.User, error) {
	var user model.User
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		foundUser, found, err := loadUserByProviderSubject(tx, identity.Provider, identity.Subject)
		if err != nil {
			return err
		}
		if found {
			user = foundUser
			return nil
		}
		var created struct{ ID uuid.UUID }
		result := tx.Raw(`
			INSERT INTO auth.users(email,display_name,password_hash,active) VALUES (?,?,NULL,true)
			ON CONFLICT (lower(email)) DO NOTHING RETURNING id`, identity.Email, identity.DisplayName).Scan(&created)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			// Another callback may have just enrolled this exact provider subject.
			matched, found, err := loadUserByProviderSubject(tx, identity.Provider, identity.Subject)
			if err != nil {
				return err
			}
			if !found {
				return authrepo.ErrSSOLinkConflict
			}
			user = matched
			return nil
		}
		now := time.Now().UTC()
		var emailRecord struct{ ID uuid.UUID }
		if err := tx.Raw(`
			INSERT INTO auth.email(user_id,address,"primary",status,verified_at)
			VALUES (?,?,true,'VERIFIED',?) RETURNING id`, created.ID, identity.Email, now).Scan(&emailRecord).Error; err != nil {
			if isDuplicate(err) {
				return authrepo.ErrSSOLinkConflict
			}
			return err
		}
		if err := attachProviderIdentity(tx, identity, emailRecord.ID); err != nil {
			return err
		}
		user = model.User{ID: created.ID, Email: identity.Email, DisplayName: identity.DisplayName}
		return nil
	})
	return user, err
}

func (r *Repository) CreateSSOExchangeCode(ctx context.Context, code model.SSOExchangeCode) error {
	return r.db.WithContext(ctx).Exec(`
		INSERT INTO auth.sso_exchange_codes(code_hash,user_id,provider,audience,exchange_challenge,setup_session_id,created_at,expires_at)
		VALUES (?,?,?,?,?,?,?,?)`, code.CodeHash, code.UserID, code.Provider, code.Audience, code.ExchangeChallenge,
		code.SetupSessionID, code.CreatedAt, code.ExpiresAt).Error
}

func (r *Repository) ConsumeSSOExchangeCode(ctx context.Context, codeHash, audience, challenge string, now time.Time) (model.User, error) {
	var user model.User
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var record struct {
			UserID            uuid.UUID
			ExpiresAt         time.Time
			UsedAt            *time.Time
			ExchangeChallenge string
		}
		result := tx.Raw(`
			SELECT user_id,expires_at,used_at,exchange_challenge FROM auth.sso_exchange_codes
			WHERE code_hash=? AND audience=? AND setup_session_id IS NULL FOR UPDATE`, codeHash, audience).Scan(&record)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 || record.UsedAt != nil || !now.Before(record.ExpiresAt) ||
			challenge == "" || !constantHashEqual(record.ExchangeChallenge, challenge) {
			return authrepo.ErrInvalidSSOAttempt
		}
		result = tx.Raw(`
			SELECT u.id,e.address AS email,u.display_name
			FROM auth.users u JOIN auth.email e ON e.user_id=u.id AND e.deleted=false
			WHERE u.id=? AND u.active AND NOT u.ownership_review_required
			ORDER BY e."primary" DESC,e.created_at ASC LIMIT 1`, record.UserID).Scan(&user)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return authrepo.ErrInvalidSSOAttempt
		}
		return tx.Exec(`UPDATE auth.sso_exchange_codes SET used_at=? WHERE code_hash=?`, now, codeHash).Error
	})
	return user, err
}

func loadUserByProviderSubject(db *gorm.DB, provider, subject string) (model.User, bool, error) {
	var user model.User
	var result *gorm.DB
	switch provider {
	case "google":
		result = db.Raw(`
			SELECT u.id,e.address AS email,u.display_name
			FROM auth.google_connect p JOIN auth.email e ON e.id=p.email_id JOIN auth.users u ON u.id=e.user_id
			WHERE p.google_user_id=? AND e.deleted=false AND u.active AND NOT u.ownership_review_required LIMIT 1`, subject).Scan(&user)
	case "apple":
		result = db.Raw(`
			SELECT u.id,e.address AS email,u.display_name
			FROM auth.apple_connect p JOIN auth.email e ON e.id=p.email_id JOIN auth.users u ON u.id=e.user_id
			WHERE p.sub=? AND e.deleted=false AND u.active AND NOT u.ownership_review_required LIMIT 1`, subject).Scan(&user)
	default:
		return model.User{}, false, errors.New("unsupported provider")
	}
	return user, result.RowsAffected > 0, result.Error
}

func attachProviderIdentity(tx *gorm.DB, identity model.ProviderIdentity, emailID uuid.UUID) error {
	authTime := identity.AuthTime
	if authTime.IsZero() {
		authTime = time.Now().UTC()
	}
	var result *gorm.DB
	switch identity.Provider {
	case "google":
		result = tx.Exec(`INSERT INTO auth.google_connect(email_id,google_user_id) VALUES (?,?) ON CONFLICT (google_user_id) DO NOTHING`, emailID, identity.Subject)
	case "apple":
		result = tx.Exec(`INSERT INTO auth.apple_connect(email_id,sub,auth_time) VALUES (?,?,?) ON CONFLICT (sub) DO UPDATE SET auth_time=EXCLUDED.auth_time`, emailID, identity.Subject, authTime.UTC())
	default:
		return errors.New("unsupported provider")
	}
	if result.Error != nil {
		return result.Error
	}
	var linked struct{ EmailID uuid.UUID }
	switch identity.Provider {
	case "google":
		result = tx.Raw(`SELECT email_id FROM auth.google_connect WHERE google_user_id=?`, identity.Subject).Scan(&linked)
	case "apple":
		result = tx.Raw(`SELECT email_id FROM auth.apple_connect WHERE sub=?`, identity.Subject).Scan(&linked)
	}
	if result.Error != nil || result.RowsAffected == 0 || linked.EmailID != emailID {
		return authrepo.ErrSSOLinkConflict
	}
	return nil
}

func isDuplicate(err error) bool {
	return err != nil && strings.Contains(strings.ToLower(err.Error()), "duplicate")
}

var _ authrepo.Repository = (*Repository)(nil)
