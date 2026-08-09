package app

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
)

type fakeClientRepo struct {
	registration model.ClientRegistration
}

func (f *fakeClientRepo) Register(_ context.Context, _ uuid.UUID, registration model.ClientRegistration) (model.ClientInstallation, error) {
	f.registration = registration
	return model.ClientInstallation{ID: uuid.New(), Timezone: registration.Timezone}, nil
}

func TestClientRegistrationRejectsOversizedMetadata(t *testing.T) {
	repository := &fakeClientRepo{}
	service := NewClientService(repository)
	metadata := make([]byte, MaxCaptureJSONBytes+1)
	for i := range metadata {
		metadata[i] = ' '
	}
	_, err := service.Register(context.Background(), uuid.New(), model.ClientRegistration{
		InstallationKey: "chrome-profile-a", ClientType: model.ClientTypeChromeExtension, Timezone: "UTC", Metadata: metadata,
	})
	if err == nil {
		t.Fatal("expected oversized metadata to be rejected")
	}
}

func TestClientRegistrationValidatesTimezone(t *testing.T) {
	repository := &fakeClientRepo{}
	service := NewClientService(repository)
	_, err := service.Register(context.Background(), uuid.New(), model.ClientRegistration{
		InstallationKey: "chrome-profile-a",
		ClientType:      model.ClientTypeChromeExtension,
		Timezone:        "Asia/Bangkok",
	})
	if err != nil {
		t.Fatalf("Register() error = %v", err)
	}
	if repository.registration.Timezone != "Asia/Bangkok" {
		t.Fatalf("unexpected timezone: %s", repository.registration.Timezone)
	}

	_, err = service.Register(context.Background(), uuid.New(), model.ClientRegistration{
		InstallationKey: "chrome-profile-a",
		ClientType:      model.ClientTypeChromeExtension,
		Timezone:        "Not/AZone",
	})
	if err == nil {
		t.Fatal("expected invalid timezone error")
	}
}
