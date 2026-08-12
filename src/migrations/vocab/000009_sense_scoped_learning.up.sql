-- Bind scored learning cards to a canonical vocabulary sense. Existing cards
-- keep their ids, review schedules, and review history; they are bound to the
-- user's current primary/selected sense when one is available.

ALTER TABLE vocab.study_cards
    ADD COLUMN vocabulary_meaning_id uuid;

ALTER TABLE vocab.study_cards
    ADD CONSTRAINT study_cards_vocabulary_meaning_fk
        FOREIGN KEY (vocabulary_meaning_id)
        REFERENCES vocab.vocabulary_meanings(id);

UPDATE vocab.study_cards sc
SET vocabulary_meaning_id = (
    SELECT vm.id
    FROM vocab.user_vocabularies uv
    JOIN vocab.vocabulary_meanings vm
      ON vm.vocabulary_item_id = uv.vocabulary_item_id
     AND vm.meaning_language_code = uv.translation_language_code
    LEFT JOIN vocab.user_vocabulary_meanings uvm
      ON uvm.user_vocabulary_id = uv.id
     AND uvm.vocabulary_meaning_id = vm.id
    WHERE uv.id = sc.user_vocabulary_id
    ORDER BY (COALESCE(uvm.selected,false) AND COALESCE(uvm.is_primary,false)) DESC,
             COALESCE(uvm.selected,false) DESC,
             vm.position,
             vm.id
    LIMIT 1
)
WHERE sc.vocabulary_meaning_id IS NULL;

ALTER TABLE vocab.study_cards
    DROP CONSTRAINT study_cards_identity_uq;

CREATE UNIQUE INDEX study_cards_sense_identity_uq
    ON vocab.study_cards(user_vocabulary_id, vocabulary_meaning_id, card_type)
    WHERE vocabulary_meaning_id IS NOT NULL;

CREATE UNIQUE INDEX study_cards_unbound_identity_uq
    ON vocab.study_cards(user_vocabulary_id, card_type)
    WHERE vocabulary_meaning_id IS NULL;

CREATE INDEX study_cards_sense_enabled_idx
    ON vocab.study_cards(user_id, user_vocabulary_id, vocabulary_meaning_id)
    WHERE enabled = true;

ALTER TABLE vocab.vocabulary_sources
    ADD COLUMN study_card_id uuid REFERENCES vocab.study_cards(id) ON DELETE SET NULL;

UPDATE vocab.vocabulary_sources vs
SET study_card_id = (
    SELECT sc.id
    FROM vocab.study_cards sc
    WHERE sc.user_vocabulary_id = vs.user_vocabulary_id
      AND sc.user_id = vs.user_id
      AND sc.card_type = 'RECALL_MEANING'
    ORDER BY sc.created_at, sc.id
    LIMIT 1
)
WHERE vs.study_card_id IS NULL;

CREATE INDEX vocabulary_sources_study_card_idx
    ON vocab.vocabulary_sources(study_card_id)
    WHERE study_card_id IS NOT NULL;

COMMENT ON COLUMN vocab.study_cards.vocabulary_meaning_id IS
    'Canonical sense learned by this scored card; NULL is a temporary/legacy state while lexical enrichment has not produced a sense yet';
COMMENT ON COLUMN vocab.vocabulary_sources.study_card_id IS
    'Scored recall card returned for this idempotent capture event; preserves replay identity when the learner later changes selected senses';
