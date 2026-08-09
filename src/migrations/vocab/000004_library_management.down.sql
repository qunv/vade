DROP TABLE IF EXISTS vocab.user_vocabulary_tags;
DROP TABLE IF EXISTS vocab.tags;
DROP INDEX IF EXISTS vocab.user_vocabularies_archive_idx;
DROP INDEX IF EXISTS vocab.user_vocabularies_favorite_idx;
ALTER TABLE vocab.user_vocabularies DROP CONSTRAINT IF EXISTS user_vocabularies_version_positive;
ALTER TABLE vocab.user_vocabularies DROP COLUMN IF EXISTS archived_at;
ALTER TABLE vocab.user_vocabularies DROP COLUMN IF EXISTS version;
ALTER TABLE vocab.user_vocabularies DROP COLUMN IF EXISTS favorite;
