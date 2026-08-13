package vocab

import (
	"context"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
)

func (r *Repository) Register(ctx context.Context, userID uuid.UUID, registration model.ClientRegistration) (model.ClientInstallation, error) {
	var result model.ClientInstallation
	q := `
		INSERT INTO vocab.client_installations
			(user_id, client_type, installation_key, timezone, notifications_enabled, last_seen_at, metadata)
		VALUES (?, ?, ?, ?, ?, now(), CAST(? AS jsonb))
		ON CONFLICT (user_id, client_type, installation_key)
		DO UPDATE SET
			timezone = EXCLUDED.timezone,
			notifications_enabled = EXCLUDED.notifications_enabled,
			last_seen_at = now(),
			metadata = EXCLUDED.metadata,
			updated_at = now()
		RETURNING id, client_type, installation_key, timezone, notifications_enabled, last_seen_at`
	if err := r.db.WithContext(ctx).Raw(q,
		userID, registration.ClientType, registration.InstallationKey, registration.Timezone,
		registration.NotificationsEnabled, string(registration.Metadata),
	).Scan(&result).Error; err != nil {
		return model.ClientInstallation{}, err
	}
	result.LastSeenAt = result.LastSeenAt.UTC()
	return result, nil
}
