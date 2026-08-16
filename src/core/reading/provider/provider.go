package provider

import (
	"context"

	"vade.dev/core/reading/model"
)

// Source is the source-neutral Reading ingestion port. Stable source identity
// is distinct from per-article publisher/provenance fields.
type Source interface {
	Descriptor() model.SourceDescriptor
	Fetch(ctx context.Context) ([]model.RawArticle, error)
}
