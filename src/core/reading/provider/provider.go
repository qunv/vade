package provider

import (
	"context"

	"vade.dev/core/reading/model"
)

type Provider interface {
	Name() string
	Fetch(ctx context.Context) ([]model.RawArticle, error)
}
