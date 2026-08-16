\set ON_ERROR_STOP on

-- Required psql variables:
--   user_id      UUID created through the real Vade signup API
--   vocab_count  number of active vocabulary rows to seed
--   review_count       number of review history rows to seed
--   review_window_days time span over which historical reviews are distributed

INSERT INTO vocab.srs_profiles
    (id,user_id,name,algorithm_code,algorithm_version,desired_retention,parameters,is_default)
VALUES
    (md5('perf:profile:' || :'user_id')::uuid, :'user_id'::uuid, 'Performance profile', 'FSRS', '6', 0.9000, '{}'::jsonb, true)
ON CONFLICT DO NOTHING;

INSERT INTO vocab.learning_preferences
    (user_id,new_cards_per_day,review_goal_per_day,preferred_source_language,preferred_target_language,
     preferred_pronunciation_locale,auto_play_pronunciation,desired_retention,
     productive_recall_enabled,cloze_practice_enabled,listening_practice_enabled,typing_practice_enabled,adaptive_cards_enabled)
VALUES
    (:'user_id'::uuid, 20, 50, 'en', 'vi', 'en-US', false, 0.9000, true, true, true, false, true)
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO vocab.reminder_preferences (user_id,enabled,timezone)
VALUES (:'user_id'::uuid,false,'UTC')
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO vocab.vocabulary_items
    (id,language_code,item_type,display_text,normalized_text,lemma,phonetic,metadata,created_at,updated_at)
SELECT
    md5('perf:item:' || g::text)::uuid,
    'en','WORD',
    'PerfWord' || lpad(g::text,8,'0'),
    'perfword' || lpad(g::text,8,'0'),
    'perfword' || lpad(g::text,8,'0'),
    '/pɜːf' || (g % 10)::text || '/',
    jsonb_build_object('performance_seed',true,'sequence',g),
    now() - make_interval(secs => (g % 2592000)::int),
    now() - make_interval(secs => (g % 604800)::int)
FROM generate_series(1, :'vocab_count'::bigint) AS series(g)
ON CONFLICT (language_code,item_type,normalized_text) DO NOTHING;

INSERT INTO vocab.vocabulary_meanings
    (id,vocabulary_item_id,meaning_language_code,part_of_speech,meaning_text,definition_text,
     example_sentence,example_translation,source_name,position,is_verified,metadata)
SELECT
    md5('perf:meaning:' || g::text)::uuid,
    md5('perf:item:' || g::text)::uuid,
    'vi','noun',
    'nghĩa hiệu năng ' || g::text,
    'Performance definition for vocabulary item ' || g::text,
    'This is performance example ' || g::text || '.',
    'Đây là ví dụ hiệu năng ' || g::text || '.',
    'performance-seed',1,true,'{"performance_seed":true}'::jsonb
FROM generate_series(1, :'vocab_count'::bigint) AS series(g)
ON CONFLICT (vocabulary_item_id,meaning_language_code,position) DO NOTHING;

INSERT INTO vocab.vocabulary_pronunciations
    (id,vocabulary_item_id,locale,system,phonetic,source_name,is_primary)
SELECT
    md5('perf:pronunciation:' || g::text)::uuid,
    md5('perf:item:' || g::text)::uuid,
    'en-US','IPA','/pɜːf' || (g % 10)::text || '/','performance-seed',true
FROM generate_series(1, :'vocab_count'::bigint) AS series(g)
ON CONFLICT (vocabulary_item_id,locale,system,phonetic) DO NOTHING;

INSERT INTO vocab.vocabulary_enrichments
    (vocabulary_item_id,translation_language_code,status,enrichment_version,provider,last_attempt_at,completed_at)
SELECT
    md5('perf:item:' || g::text)::uuid,'vi','READY',1,'performance-seed',now(),now()
FROM generate_series(1, :'vocab_count'::bigint) AS series(g)
ON CONFLICT (vocabulary_item_id,translation_language_code) DO UPDATE
SET status='READY',provider='performance-seed',completed_at=now(),updated_at=now();

INSERT INTO vocab.user_vocabularies
    (id,user_id,vocabulary_item_id,translation_language_code,status,first_saved_at,last_saved_at,
     save_count,created_at,updated_at,favorite,version)
SELECT
    md5('perf:user-vocab:' || g::text)::uuid,
    :'user_id'::uuid,
    md5('perf:item:' || g::text)::uuid,
    'vi','ACTIVE',
    now() - make_interval(secs => ((g % 7776000) + 604800)::int),
    now() - make_interval(secs => (g % 604800)::int),
    1 + (g % 4)::int,
    now() - make_interval(secs => ((g % 7776000) + 604800)::int),
    now() - make_interval(secs => (g % 604800)::int),
    (g % 20 = 0),1
FROM generate_series(1, :'vocab_count'::bigint) AS series(g)
ON CONFLICT (user_id,vocabulary_item_id,translation_language_code) DO NOTHING;

INSERT INTO vocab.user_vocabulary_meanings
    (user_vocabulary_id,vocabulary_meaning_id,selected,is_primary,selection_source,context_score,context_ranked_at)
SELECT
    md5('perf:user-vocab:' || g::text)::uuid,
    md5('perf:meaning:' || g::text)::uuid,
    true,true,'AUTO_DEFAULT',0.8,now()
FROM generate_series(1, :'vocab_count'::bigint) AS series(g)
ON CONFLICT (user_vocabulary_id,vocabulary_meaning_id) DO NOTHING;

INSERT INTO vocab.study_cards
    (id,user_id,user_vocabulary_id,vocabulary_meaning_id,card_type,enabled,prompt_config,created_at,updated_at)
SELECT
    md5('perf:card:' || g::text)::uuid,
    :'user_id'::uuid,
    md5('perf:user-vocab:' || g::text)::uuid,
    md5('perf:meaning:' || g::text)::uuid,
    'RECALL_MEANING',true,'{}'::jsonb,
    now() - make_interval(secs => ((g % 7776000) + 604800)::int),now()
FROM generate_series(1, :'vocab_count'::bigint) AS series(g)
ON CONFLICT DO NOTHING;

INSERT INTO vocab.review_schedules
    (card_id,user_id,srs_profile_id,state,due_at,last_review_at,difficulty,stability,repetitions,lapses,
     learning_step,scheduled_days,algorithm_state,version,created_at,updated_at,introduced_at)
SELECT
    md5('perf:card:' || g::text)::uuid,
    :'user_id'::uuid,
    md5('perf:profile:' || :'user_id')::uuid,
    CASE WHEN g % 5 = 0 THEN 'NEW' ELSE 'REVIEW' END,
    CASE
      WHEN g % 5 = 0 THEN now()
      WHEN g % 10 IN (1,2,3) THEN now() - make_interval(secs => ((g % 86400) + 60)::int)
      ELSE now() + make_interval(secs => ((g % 604800) + 60)::int)
    END,
    CASE WHEN g % 5 = 0 THEN NULL ELSE now() - make_interval(secs => ((g % 2592000) + 60)::int) END,
    CASE WHEN g % 5 = 0 THEN NULL ELSE 2.0 + (g % 50)::numeric / 10 END,
    CASE WHEN g % 5 = 0 THEN NULL ELSE 1.0 + (g % 600)::numeric / 10 END,
    CASE WHEN g % 5 = 0 THEN 0 ELSE 1 + (g % 12)::int END,
    CASE WHEN g % 5 = 0 THEN 0 ELSE (g % 5)::int END,
    NULL,
    CASE WHEN g % 5 = 0 THEN NULL ELSE 1 + (g % 60)::int END,
    '{}'::jsonb,
    CASE WHEN g % 5 = 0 THEN 1 ELSE 2 + (g % 12)::bigint END,
    now() - make_interval(secs => ((g % 7776000) + 604800)::int),now(),
    CASE WHEN g % 5 = 0 THEN NULL ELSE now() - make_interval(secs => ((g % 5184000) + 60)::int) END
FROM generate_series(1, :'vocab_count'::bigint) AS series(g)
ON CONFLICT (card_id) DO NOTHING;

INSERT INTO vocab.vocabulary_sources
    (id,user_id,user_vocabulary_id,study_card_id,client_capture_id,source_type,page_url,page_title,
     captured_text,context_sentence,anchor_data,metadata,captured_at)
SELECT
    md5('perf:source:' || g::text)::uuid,
    :'user_id'::uuid,
    md5('perf:user-vocab:' || g::text)::uuid,
    md5('perf:card:' || g::text)::uuid,
    md5('perf:capture:' || g::text)::uuid,
    'WEB',
    'https://example.test/performance/' || g::text,
    'Performance article ' || g::text,
    'PerfWord' || lpad(g::text,8,'0'),
    'This performance context contains PerfWord' || lpad(g::text,8,'0') || ' in a realistic sentence.',
    '{}'::jsonb,'{"performance_seed":true}'::jsonb,
    now() - make_interval(secs => (g % 604800)::int)
FROM generate_series(1, :'vocab_count'::bigint) AS series(g)
ON CONFLICT (user_id,client_capture_id) DO NOTHING;

INSERT INTO vocab.review_events
    (id,user_id,card_id,srs_profile_id,client_review_id,reviewed_at,rating,duration_ms,
     previous_state,next_state,previous_due_at,next_due_at,next_difficulty,next_stability,
     next_repetitions,next_lapses,elapsed_days,scheduled_days,schedule_version_before,schedule_version_after,
     response_data,algorithm_state_before,algorithm_state_after,created_at)
SELECT
    md5('perf:review-event:' || g::text)::uuid,
    :'user_id'::uuid,
    md5('perf:card:' || card_seq::text)::uuid,
    md5('perf:profile:' || :'user_id')::uuid,
    md5('perf:client-review:' || g::text)::uuid,
    now() - make_interval(secs => age_seconds::int),
    1 + (g % 4)::smallint,
    300 + (g % 2700)::int,
    'REVIEW','REVIEW',
    now() - make_interval(secs => (age_seconds + 86400)::int),
    now() + make_interval(secs => ((g % 1209600) + 60)::int),
    2.0 + (g % 50)::numeric / 10,
    1.0 + (g % 1000)::numeric / 10,
    1 + (g % 30)::int,
    (g % 5)::int,
    (g % 30)::int,
    1 + (g % 60)::int,
    1,2,
    '{}'::jsonb,'{}'::jsonb,'{}'::jsonb,
    now() - make_interval(secs => age_seconds::int)
FROM generate_series(1, :'review_count'::bigint) AS series(g)
CROSS JOIN LATERAL (
    SELECT ((g - 1) % GREATEST(1, :'vocab_count'::bigint - :'vocab_count'::bigint / 5)) + 1 AS introduced_rank,
           ((g - 1) * (:'review_window_days'::bigint * 86400) / GREATEST(1, :'review_count'::bigint)) AS age_seconds
) distribution
CROSS JOIN LATERAL (
    SELECT introduced_rank + (introduced_rank - 1) / 4 AS card_seq
) mapped_card
ON CONFLICT (user_id,client_review_id) DO NOTHING;

ANALYZE vocab.vocabulary_items;
ANALYZE vocab.vocabulary_meanings;
ANALYZE vocab.user_vocabularies;
ANALYZE vocab.user_vocabulary_meanings;
ANALYZE vocab.vocabulary_sources;
ANALYZE vocab.study_cards;
ANALYZE vocab.review_schedules;
ANALYZE vocab.review_events;
