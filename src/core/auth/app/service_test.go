package app

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	authrepo "vade.dev/core/auth/repo"
)

type passwordSetupRepo struct {
	authrepo.Repository
	hasPassword  bool
	allowCreate  bool
	createdHash  string
	passwordHash string
}

func (r *passwordSetupRepo) HasPassword(context.Context, uuid.UUID) (bool, error) {
	return r.hasPassword, nil
}

func (r *passwordSetupRepo) GetPasswordHash(context.Context, uuid.UUID) (string, bool, error) {
	return r.passwordHash, r.hasPassword, nil
}

func (r *passwordSetupRepo) CreatePasswordIfMissing(_ context.Context, _, _ uuid.UUID, hash, _, _ string, _ time.Time) (bool, error) {
	r.createdHash = hash
	if !r.allowCreate || r.hasPassword {
		return false, nil
	}
	r.hasPassword = true
	r.passwordHash = hash
	return true, nil
}

func (r *passwordSetupRepo) UpdatePasswordIfCurrent(_ context.Context, _ uuid.UUID, currentHash, newHash string) (bool, error) {
	if !r.hasPassword || r.passwordHash != currentHash {
		return false, nil
	}
	r.passwordHash = newHash
	return true, nil
}

type passwordSetupHasher struct{ calls int }

func (h *passwordSetupHasher) Hash(password string) (string, error) {
	h.calls++
	return "hashed:" + password, nil
}
func (*passwordSetupHasher) Verify(hash, password string) bool { return hash == "hashed:"+password }

func TestRefreshTokenHashAndLegacySessionIDAreStable(t *testing.T) {
	raw := "refresh-token-secret"
	first := refreshTokenHash(raw)
	second := refreshTokenHash(raw)
	if first != second || len(first) != 64 || first == raw || constantHashEqual(first, refreshTokenHash(raw+"-other")) {
		t.Fatalf("unexpected refresh hash first=%q second=%q", first, second)
	}
	id := legacyRefreshSessionID(raw)
	if id != legacyRefreshSessionID(raw) || id == legacyRefreshSessionID(raw+"-other") {
		t.Fatalf("legacy session id is not deterministic: %s", id)
	}
}

func TestCreatePasswordForPasswordlessAuthenticatedAccount(t *testing.T) {
	repo := &passwordSetupRepo{allowCreate: true}
	hasher := &passwordSetupHasher{}
	service := NewService(repo, hasher, nil, Config{})
	userID := uuid.New()
	if err := service.CreatePassword(context.Background(), userID, uuid.New(), "secure-pass", "code-hash", "challenge"); err != nil {
		t.Fatal(err)
	}
	if !repo.hasPassword || repo.createdHash != "hashed:secure-pass" || hasher.calls != 1 {
		t.Fatalf("repo=%+v hasher.calls=%d", repo, hasher.calls)
	}
	if has, err := service.HasPassword(context.Background(), userID); err != nil || !has {
		t.Fatalf("has=%v err=%v", has, err)
	}
}

func TestCreatePasswordDoesNotOverwriteExistingPassword(t *testing.T) {
	repo := &passwordSetupRepo{hasPassword: true, allowCreate: true}
	hasher := &passwordSetupHasher{}
	service := NewService(repo, hasher, nil, Config{})
	if err := service.CreatePassword(context.Background(), uuid.New(), uuid.New(), "secure-pass", "code-hash", "challenge"); !errors.Is(err, ErrPasswordAlreadySet) {
		t.Fatalf("err=%v", err)
	}
	if hasher.calls != 0 || repo.createdHash != "" {
		t.Fatalf("existing password unexpectedly touched: calls=%d hash=%q", hasher.calls, repo.createdHash)
	}
}

func TestCreatePasswordRejectsBcryptOversizePassword(t *testing.T) {
	repo := &passwordSetupRepo{allowCreate: true}
	hasher := &passwordSetupHasher{}
	service := NewService(repo, hasher, nil, Config{})
	if err := service.CreatePassword(context.Background(), uuid.New(), uuid.New(), string(make([]byte, 73)), "code-hash", "challenge"); !errors.Is(err, ErrInvalidPassword) {
		t.Fatalf("err=%v", err)
	}
	if hasher.calls != 0 {
		t.Fatalf("invalid password was hashed %d times", hasher.calls)
	}
}

func TestChangePasswordVerifiesCurrentPasswordBeforeReplacingHash(t *testing.T) {
	repo := &passwordSetupRepo{hasPassword: true, passwordHash: "hashed:old-password"}
	hasher := &passwordSetupHasher{}
	service := NewService(repo, hasher, nil, Config{})
	userID := uuid.New()
	if err := service.ChangePassword(context.Background(), userID, "old-password", "new-password"); err != nil {
		t.Fatal(err)
	}
	if repo.passwordHash != "hashed:new-password" || hasher.calls != 1 {
		t.Fatalf("hash=%q hasher.calls=%d", repo.passwordHash, hasher.calls)
	}
}

func TestChangePasswordRejectsIncorrectCurrentPassword(t *testing.T) {
	repo := &passwordSetupRepo{hasPassword: true, passwordHash: "hashed:old-password"}
	hasher := &passwordSetupHasher{}
	service := NewService(repo, hasher, nil, Config{})
	if err := service.ChangePassword(context.Background(), uuid.New(), "wrong-password", "new-password"); !errors.Is(err, ErrInvalidCurrentPassword) {
		t.Fatalf("err=%v", err)
	}
	if repo.passwordHash != "hashed:old-password" || hasher.calls != 0 {
		t.Fatalf("existing password unexpectedly changed: hash=%q calls=%d", repo.passwordHash, hasher.calls)
	}
}

func TestValidEmailMatchesProviderIdentityContract(t *testing.T) {
	if !validEmail("learner@example.com") {
		t.Fatal("valid email rejected")
	}
	for _, value := range []string{"", "not-an-email", "Display <learner@example.com>"} {
		if validEmail(value) {
			t.Fatalf("invalid email accepted: %q", value)
		}
	}
}
