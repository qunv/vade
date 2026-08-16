package provider

import "context"

// Embedder converts public Reading text into vectors for shared semantic
// processing. Implementations must never receive learner-specific data.
type Embedder interface {
	ModelVersion() string
	Embed(ctx context.Context, texts []string) ([][]float32, error)
}
