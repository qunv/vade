-- Speed canonical-card lookup for Library/detail reads that must consider both
-- enabled/disabled and sense-bound/unbound cards before applying preference
-- ordering. Existing study-card indexes are partial and cannot cover that path.
CREATE INDEX study_cards_user_vocab_type_idx
    ON vocab.study_cards(user_id, user_vocabulary_id, card_type)
    INCLUDE (id, vocabulary_meaning_id, enabled, created_at);

COMMENT ON INDEX vocab.study_cards_user_vocab_type_idx IS
    'Supports canonical study-card lookup across enabled/disabled and bound/unbound cards';
