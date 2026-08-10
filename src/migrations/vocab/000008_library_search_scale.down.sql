DROP INDEX IF EXISTS vocab.user_vocabularies_recent_page_idx;
DROP INDEX IF EXISTS vocab.vocabulary_meanings_text_trgm_idx;
DROP INDEX IF EXISTS vocab.user_vocabularies_personal_note_trgm_idx;
DROP INDEX IF EXISTS vocab.user_vocabularies_custom_meaning_trgm_idx;
DROP INDEX IF EXISTS vocab.vocabulary_items_normalized_text_trgm_idx;
DROP INDEX IF EXISTS vocab.vocabulary_items_display_text_trgm_idx;

-- pg_trgm is intentionally retained because extensions are database-scoped and
-- may be shared by objects outside the vocab schema.
