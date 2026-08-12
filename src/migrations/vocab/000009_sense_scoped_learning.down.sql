DROP INDEX IF EXISTS vocab.vocabulary_sources_study_card_idx;
ALTER TABLE vocab.vocabulary_sources DROP COLUMN IF EXISTS study_card_id;

DROP INDEX IF EXISTS vocab.study_cards_sense_enabled_idx;
DROP INDEX IF EXISTS vocab.study_cards_unbound_identity_uq;
DROP INDEX IF EXISTS vocab.study_cards_sense_identity_uq;

-- A down migration can only restore the legacy one-card-per-type identity by
-- removing additional sense cards. Production evolution is forward-only; this
-- exists for disposable migration tests/development rollback only.
DELETE FROM vocab.study_cards newer
USING vocab.study_cards older
WHERE newer.user_vocabulary_id = older.user_vocabulary_id
  AND newer.card_type = older.card_type
  AND newer.id::text > older.id::text;

ALTER TABLE vocab.study_cards
    DROP CONSTRAINT IF EXISTS study_cards_vocabulary_meaning_fk,
    DROP COLUMN IF EXISTS vocabulary_meaning_id;

ALTER TABLE vocab.study_cards
    ADD CONSTRAINT study_cards_identity_uq UNIQUE (user_vocabulary_id, card_type);
