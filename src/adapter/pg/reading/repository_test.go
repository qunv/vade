package reading

import (
	"strings"
	"testing"
)

func TestTopicMemoryLoadContractIsVersionedBoundedAndReadingScoped(t *testing.T) {
	for _, required := range []string{
		"FROM reading.topic_identities",
		"WHERE model_version = ?",
		"last_seen_date >= ?",
		"last_seen_date < ?",
		"LIMIT ?",
		"reading.topic_daily_snapshots",
		"snapshot_date >= ?",
		"snapshot_date < ?",
	} {
		if !strings.Contains(loadRecentTopicMemorySQL, required) {
			t.Fatalf("topic memory load lost contract %q:\n%s", required, loadRecentTopicMemorySQL)
		}
	}
	for _, forbidden := range []string{"vocab.", "auth.", "pgvector", "vector("} {
		if strings.Contains(strings.ToLower(loadRecentTopicMemorySQL), strings.ToLower(forbidden)) {
			t.Fatalf("topic memory load crossed bounded context or vector infra with %q", forbidden)
		}
	}
}

func TestTopicMemoryPersistenceContractIsIdempotentAndReadingScoped(t *testing.T) {
	for _, sql := range []string{upsertTopicIdentitySQL, upsertTopicSnapshotSQL} {
		if !strings.Contains(sql, "ON CONFLICT") || !strings.Contains(sql, "reading.") {
			t.Fatalf("memory upsert lost idempotency/scope:\n%s", sql)
		}
		if strings.Contains(strings.ToLower(sql), "vocab.") || strings.Contains(strings.ToLower(sql), "auth.") {
			t.Fatalf("memory upsert crossed bounded context:\n%s", sql)
		}
	}
	if !strings.Contains(upsertTopicSnapshotSQL, "topic_identity_id, snapshot_date") {
		t.Fatalf("daily snapshot conflict key missing:\n%s", upsertTopicSnapshotSQL)
	}
}
