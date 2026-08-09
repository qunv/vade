package app

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
	"vade.dev/core/vocab/repo"
)

var ErrInvalidClientRegistration = errors.New("invalid client registration")

type ClientService struct {
	repository repo.ClientRepository
}

func NewClientService(repository repo.ClientRepository) *ClientService {
	return &ClientService{repository: repository}
}

func (s *ClientService) Register(ctx context.Context, userID uuid.UUID, registration model.ClientRegistration) (model.ClientInstallation, error) {
	registration.InstallationKey = strings.TrimSpace(registration.InstallationKey)
	registration.Timezone = strings.TrimSpace(registration.Timezone)
	if registration.Timezone == "" {
		registration.Timezone = "UTC"
	}
	if userID == uuid.Nil || registration.InstallationKey == "" || len(registration.InstallationKey) > 160 ||
		!registration.ClientType.Valid() || len(registration.Timezone) > 64 {
		return model.ClientInstallation{}, ErrInvalidClientRegistration
	}
	if _, err := time.LoadLocation(registration.Timezone); err != nil {
		return model.ClientInstallation{}, ErrInvalidClientRegistration
	}
	if len(registration.Metadata) == 0 {
		registration.Metadata = []byte("{}")
	}
	if len(registration.Metadata) > MaxCaptureJSONBytes || !json.Valid(registration.Metadata) {
		return model.ClientInstallation{}, ErrInvalidClientRegistration
	}
	return s.repository.Register(ctx, userID, registration)
}
