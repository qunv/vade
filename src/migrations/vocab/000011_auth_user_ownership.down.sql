ALTER TABLE vocab.review_events
    DROP CONSTRAINT IF EXISTS review_events_profile_fk,
    ADD CONSTRAINT review_events_profile_fk
        FOREIGN KEY (srs_profile_id, user_id)
        REFERENCES vocab.srs_profiles(id, user_id);

ALTER TABLE vocab.review_schedules
    DROP CONSTRAINT IF EXISTS review_schedules_profile_fk,
    ADD CONSTRAINT review_schedules_profile_fk
        FOREIGN KEY (srs_profile_id, user_id)
        REFERENCES vocab.srs_profiles(id, user_id);

ALTER TABLE vocab.tags DROP CONSTRAINT IF EXISTS tags_user_id_fkey;
ALTER TABLE vocab.reminder_preferences DROP CONSTRAINT IF EXISTS reminder_preferences_user_id_fkey;
ALTER TABLE vocab.learning_preferences DROP CONSTRAINT IF EXISTS learning_preferences_user_id_fkey;
ALTER TABLE vocab.srs_profiles DROP CONSTRAINT IF EXISTS srs_profiles_user_id_fkey;
ALTER TABLE vocab.client_installations DROP CONSTRAINT IF EXISTS client_installations_user_id_fkey;
ALTER TABLE vocab.user_vocabularies DROP CONSTRAINT IF EXISTS user_vocabularies_user_id_fkey;

COMMENT ON COLUMN vocab.user_vocabularies.user_id IS
    'External identity subject UUID; intentionally not foreign-keyed to the identity database';
