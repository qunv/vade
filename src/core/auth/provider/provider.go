package provider

import (
	"context"

	"vade.dev/core/auth/model"
)

const (
	Google = "google"
	Apple  = "apple"
)

// IdentityProvider owns the external OAuth/OIDC protocol for one SSO provider.
// The HTTP transport supplies replay-protection values and receives only a verified identity.
type IdentityProvider interface {
	AuthorizationURL(state, verifier, nonce string) (string, error)
	Authenticate(ctx context.Context, code, verifier, nonce string) (model.ProviderIdentity, error)
}
