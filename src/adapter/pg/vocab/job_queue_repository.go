package vocab

import (
	"context"
	"time"

	"vade.dev/core/vocab/model"
)

// JobQueueStats groups the enrichment job queue by type and status for
// operations metrics.
func (r *Repository) JobQueueStats(ctx context.Context, now time.Time) ([]model.JobQueueStat, error) {
	var stats []model.JobQueueStat
	err := r.db.WithContext(ctx).Raw(`
		SELECT job_type,status,count(*) AS count,
		       count(*) FILTER (WHERE status IN ('PENDING','FAILED') AND next_attempt_at<=?) AS ready,
		       COALESCE(EXTRACT(EPOCH FROM (?::timestamptz - min(next_attempt_at) FILTER (WHERE status IN ('PENDING','FAILED') AND next_attempt_at<=?))),0) AS oldest_ready_seconds
		FROM vocab.enrichment_jobs
		GROUP BY job_type,status
		ORDER BY job_type,status`, now.UTC(), now.UTC(), now.UTC()).Scan(&stats).Error
	return stats, err
}
