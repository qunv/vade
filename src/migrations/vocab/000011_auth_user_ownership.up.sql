-- Enforce account ownership for the root user-owned vocabulary aggregates.
--
-- Earlier vocab migrations intentionally treated user_id as an external subject
-- UUID so the bounded context could move to another database. Vade currently
-- deploys auth and vocab in the same PostgreSQL database, so enforce the
-- relationship at the database boundary while keeping the domain model opaque
-- to auth implementation details.
--
-- Child tables such as study_cards, vocabulary_sources, review_schedules, and
-- review_events already carry composite owner FKs through these roots and do
-- not need redundant direct references to auth.users.
--
-- The profile FKs are made deferrable (while retaining NO ACTION) so an account
-- delete can cascade both the SRS profile root and the study-card branch in one
-- transaction. Deleting an SRS profile by itself is still rejected at commit
-- while schedules/history reference it.

ALTER TABLE vocab.review_schedules
    DROP CONSTRAINT review_schedules_profile_fk,
    ADD CONSTRAINT review_schedules_profile_fk
        FOREIGN KEY (srs_profile_id, user_id)
        REFERENCES vocab.srs_profiles(id, user_id)
        DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE vocab.review_events
    DROP CONSTRAINT review_events_profile_fk,
    ADD CONSTRAINT review_events_profile_fk
        FOREIGN KEY (srs_profile_id, user_id)
        REFERENCES vocab.srs_profiles(id, user_id)
        DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE vocab.user_vocabularies
    ADD CONSTRAINT user_vocabularies_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE NOT VALID;

ALTER TABLE vocab.client_installations
    ADD CONSTRAINT client_installations_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE NOT VALID;

ALTER TABLE vocab.srs_profiles
    ADD CONSTRAINT srs_profiles_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE NOT VALID;

ALTER TABLE vocab.learning_preferences
    ADD CONSTRAINT learning_preferences_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE NOT VALID;

ALTER TABLE vocab.reminder_preferences
    ADD CONSTRAINT reminder_preferences_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE NOT VALID;

ALTER TABLE vocab.tags
    ADD CONSTRAINT tags_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE NOT VALID;

ALTER TABLE vocab.user_vocabularies VALIDATE CONSTRAINT user_vocabularies_user_id_fkey;
ALTER TABLE vocab.client_installations VALIDATE CONSTRAINT client_installations_user_id_fkey;
ALTER TABLE vocab.srs_profiles VALIDATE CONSTRAINT srs_profiles_user_id_fkey;
ALTER TABLE vocab.learning_preferences VALIDATE CONSTRAINT learning_preferences_user_id_fkey;
ALTER TABLE vocab.reminder_preferences VALIDATE CONSTRAINT reminder_preferences_user_id_fkey;
ALTER TABLE vocab.tags VALIDATE CONSTRAINT tags_user_id_fkey;

COMMENT ON COLUMN vocab.user_vocabularies.user_id IS
    'Vade account owner UUID; referential integrity is enforced against auth.users while auth and vocab share one database';
