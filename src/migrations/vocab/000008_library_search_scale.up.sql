-- Scalable Library search and deterministic recent-page traversal.
-- pg_trgm lets the existing substring semantics use GIN indexes instead of
-- degrading into sequential scans as the lexical catalog grows.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX vocabulary_items_display_text_trgm_idx
    ON vocab.vocabulary_items USING gin (lower(display_text) gin_trgm_ops);

CREATE INDEX vocabulary_items_normalized_text_trgm_idx
    ON vocab.vocabulary_items USING gin (lower(normalized_text) gin_trgm_ops);

CREATE INDEX user_vocabularies_custom_meaning_trgm_idx
    ON vocab.user_vocabularies USING gin (lower(custom_meaning) gin_trgm_ops)
    WHERE custom_meaning IS NOT NULL;

CREATE INDEX user_vocabularies_personal_note_trgm_idx
    ON vocab.user_vocabularies USING gin (lower(personal_note) gin_trgm_ops)
    WHERE personal_note IS NOT NULL;

CREATE INDEX vocabulary_meanings_text_trgm_idx
    ON vocab.vocabulary_meanings USING gin (lower(meaning_text) gin_trgm_ops);

CREATE INDEX user_vocabularies_recent_page_idx
    ON vocab.user_vocabularies(user_id, status, last_saved_at DESC, id DESC);

COMMENT ON INDEX vocab.user_vocabularies_recent_page_idx IS 'Supports deterministic keyset pagination for Library recent sort';
