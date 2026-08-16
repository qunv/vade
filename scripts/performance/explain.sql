\set ON_ERROR_STOP on
\pset pager off

\echo '=== progress_snapshot ==='
EXPLAIN (ANALYZE, BUFFERS, SETTINGS, SUMMARY)
WITH active_cards AS MATERIALIZED (
    SELECT sc.id AS card_id,sc.enabled
    FROM vocab.study_cards sc
    JOIN vocab.user_vocabularies uv ON uv.id=sc.user_vocabulary_id AND uv.user_id=sc.user_id
    WHERE sc.user_id=:'user_id'::uuid AND uv.status='ACTIVE'
), schedule_base AS MATERIALIZED (
    SELECT ac.enabled,rs.introduced_at,rs.due_at,
           rs.state NOT IN ('SUSPENDED','BURIED') AS reviewable,
           rs.state='NEW' AS is_new,rs.scheduled_days,rs.lapses
    FROM vocab.review_schedules rs
    JOIN active_cards ac ON ac.card_id=rs.card_id
    WHERE rs.user_id=:'user_id'::uuid
), schedule_summary AS (
    SELECT
        count(*) FILTER (WHERE enabled=true AND introduced_at IS NOT NULL AND due_at<=now() AND reviewable) AS due_now,
        count(*) FILTER (WHERE introduced_at>=date_trunc('day',now())) AS new_today,
        count(*) FILTER (WHERE introduced_at>=date_trunc('day',now())-interval '6 days') AS new7_days,
        count(*) FILTER (WHERE introduced_at IS NOT NULL AND COALESCE(scheduled_days,0)>=21 AND COALESCE(lapses,0)<3) AS mature_words,
        count(*) FILTER (WHERE introduced_at IS NOT NULL AND COALESCE(lapses,0)>=3) AS difficult_words,
        count(*) FILTER (WHERE enabled=true AND introduced_at IS NULL AND is_new) AS new_count,
        count(*) FILTER (WHERE enabled=true AND introduced_at>=date_trunc('day',now())) AS introduced_today,
        count(*) FILTER (WHERE enabled=true AND introduced_at IS NOT NULL AND due_at<date_trunc('day',now())+interval '1 day' AND reviewable) AS remaining_cards
    FROM schedule_base
), review_summary AS (
    SELECT
        count(*) FILTER (WHERE reviewed_at>=date_trunc('day',now())) AS reviews_today,
        count(*) FILTER (WHERE reviewed_at>=date_trunc('day',now())-interval '6 days') AS reviews7_days,
        count(*) FILTER (WHERE rating>=3) AS remembered_reviews30,
        count(*) AS total_reviews30,
        COALESCE(round(avg(duration_ms) FILTER (WHERE reviewed_at>=date_trunc('day',now())-interval '6 days' AND duration_ms IS NOT NULL))::int,0) AS average_duration_ms7
    FROM vocab.review_events
    WHERE user_id=:'user_id'::uuid AND reviewed_at>=date_trunc('day',now())-interval '29 days'
), word_summary AS (
    SELECT count(*) AS active_words
    FROM vocab.user_vocabularies
    WHERE user_id=:'user_id'::uuid AND status='ACTIVE'
), activity_days AS (
    SELECT local_day AS day
    FROM generate_series(
        timezone('UTC',date_trunc('day',now())-interval '365 days'),
        timezone('UTC',date_trunc('day',now())+interval '1 day'),
        interval '1 day'
    ) AS days(local_day)
), activity_rows AS (
    SELECT to_char(day,'YYYY-MM-DD') AS day
    FROM activity_days
    WHERE EXISTS (
        SELECT 1
        FROM vocab.review_events re
        WHERE re.user_id=:'user_id'::uuid
          AND re.reviewed_at>=day AT TIME ZONE 'UTC'
          AND re.reviewed_at<(day+interval '1 day') AT TIME ZONE 'UTC'
    )
), activity_summary AS (
    SELECT COALESCE(jsonb_agg(day ORDER BY day DESC),'[]'::jsonb) AS activity_json
    FROM activity_rows
), today_summary AS (
    SELECT count(*) AS completed_cards
    FROM (
        SELECT DISTINCT re.card_id
        FROM vocab.review_events re
        JOIN active_cards ac ON ac.card_id=re.card_id AND ac.enabled=true
        JOIN vocab.review_schedules current_rs ON current_rs.card_id=re.card_id AND current_rs.user_id=re.user_id
        WHERE re.user_id=:'user_id'::uuid
          AND re.reviewed_at>=date_trunc('day',now())
          AND re.reviewed_at<date_trunc('day',now())+interval '1 day'
          AND NOT (
              current_rs.introduced_at IS NOT NULL
              AND current_rs.due_at<date_trunc('day',now())+interval '1 day'
              AND current_rs.state NOT IN ('SUSPENDED','BURIED')
          )
    ) completed
), workload_rows AS (
    SELECT to_char(timezone('UTC',due_at),'YYYY-MM-DD') AS date,count(*) AS count
    FROM schedule_base
    WHERE enabled=true AND introduced_at IS NOT NULL
      AND due_at>=date_trunc('day',now())
      AND due_at<date_trunc('day',now())+interval '7 days'
      AND reviewable
    GROUP BY date
), workload_summary AS (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('Date',date,'Count',count) ORDER BY date),'[]'::jsonb) AS workload_json
    FROM workload_rows
), preferences AS (
    SELECT jsonb_build_object(
        'NewCardsPerDay',new_cards_per_day,
        'ReviewGoalPerDay',review_goal_per_day,
        'PreferredSourceLanguage',preferred_source_language,
        'PreferredTargetLanguage',preferred_target_language,
        'PreferredPronunciationLocale',preferred_pronunciation_locale,
        'AutoPlayPronunciation',auto_play_pronunciation,
        'DesiredRetention',desired_retention,
        'ProductiveRecallEnabled',productive_recall_enabled,
        'ClozePracticeEnabled',cloze_practice_enabled,
        'ListeningPracticeEnabled',listening_practice_enabled,
        'TypingPracticeEnabled',typing_practice_enabled,
        'AdaptiveCardsEnabled',adaptive_cards_enabled
    ) AS preferences_json
    FROM vocab.learning_preferences
    WHERE user_id=:'user_id'::uuid
)
SELECT ss.*,rs.*,ws.*,ts.completed_cards,a.activity_json,w.workload_json,p.preferences_json
FROM schedule_summary ss
CROSS JOIN review_summary rs
CROSS JOIN word_summary ws
CROSS JOIN today_summary ts
CROSS JOIN activity_summary a
CROSS JOIN workload_summary w
LEFT JOIN preferences p ON true;

\echo '=== study_counts ==='
EXPLAIN (ANALYZE, BUFFERS, SETTINGS, SUMMARY)
SELECT
    count(*) FILTER (WHERE rs.introduced_at IS NOT NULL AND rs.due_at<=now() AND rs.state NOT IN ('SUSPENDED','BURIED')) AS due_count,
    count(*) FILTER (WHERE rs.introduced_at IS NULL AND rs.state='NEW') AS new_count,
    count(*) FILTER (WHERE rs.introduced_at>=date_trunc('day',now())) AS introduced_today
FROM vocab.review_schedules rs
JOIN vocab.study_cards sc ON sc.id=rs.card_id AND sc.user_id=rs.user_id
JOIN vocab.user_vocabularies uv ON uv.id=sc.user_vocabulary_id AND uv.user_id=sc.user_id
WHERE rs.user_id=:'user_id'::uuid AND sc.enabled=true AND uv.status='ACTIVE';

\echo '=== due_cards ==='
EXPLAIN (ANALYZE, BUFFERS, SETTINGS, SUMMARY)
SELECT sc.id,uv.id,vi.display_text,rs.due_at,rs.version,
       primary_meaning.meaning_text,latest_source.context_sentence
FROM vocab.review_schedules rs
JOIN vocab.study_cards sc ON sc.id=rs.card_id AND sc.user_id=rs.user_id
JOIN vocab.user_vocabularies uv ON uv.id=sc.user_vocabulary_id AND uv.user_id=sc.user_id
JOIN vocab.vocabulary_items vi ON vi.id=uv.vocabulary_item_id
LEFT JOIN LATERAL (
    SELECT vm.meaning_text
    FROM vocab.vocabulary_meanings vm
    LEFT JOIN vocab.user_vocabulary_meanings uvm
      ON uvm.vocabulary_meaning_id=vm.id AND uvm.user_vocabulary_id=uv.id
    WHERE vm.vocabulary_item_id=vi.id AND vm.meaning_language_code=uv.translation_language_code
      AND (sc.vocabulary_meaning_id IS NULL OR vm.id=sc.vocabulary_meaning_id)
    ORDER BY (sc.vocabulary_meaning_id IS NOT NULL AND vm.id=sc.vocabulary_meaning_id) DESC,
             (COALESCE(uvm.selected,false) AND COALESCE(uvm.is_primary,false)) DESC,
             COALESCE(uvm.selected,false) DESC,vm.position,vm.id
    LIMIT 1
) primary_meaning ON true
LEFT JOIN LATERAL (
    SELECT vs.context_sentence
    FROM vocab.vocabulary_sources vs
    WHERE vs.user_vocabulary_id=uv.id AND vs.user_id=uv.user_id
    ORDER BY vs.captured_at DESC,vs.id DESC
    LIMIT 1
) latest_source ON true
WHERE rs.user_id=:'user_id'::uuid
  AND rs.introduced_at IS NOT NULL AND rs.due_at<=now()
  AND rs.state NOT IN ('SUSPENDED','BURIED') AND sc.enabled=true AND uv.status='ACTIVE'
ORDER BY rs.due_at,rs.card_id
LIMIT 20;

\echo '=== library_count_recent ==='
EXPLAIN (ANALYZE, BUFFERS, SETTINGS, SUMMARY)
SELECT count(*)
FROM vocab.user_vocabularies uv
WHERE uv.user_id=:'user_id'::uuid AND uv.status='ACTIVE';

\echo '=== library_data_recent ==='
EXPLAIN (ANALYZE, BUFFERS, SETTINGS, SUMMARY)
SELECT uv.id,uv.vocabulary_item_id,vi.display_text,vi.normalized_text,
       primary_meaning.meaning_text,sc.id AS card_id,rs.due_at,rs.introduced_at,tags.tag_list
FROM vocab.user_vocabularies uv
JOIN vocab.vocabulary_items vi ON vi.id=uv.vocabulary_item_id
LEFT JOIN LATERAL (
    SELECT candidate.id,candidate.vocabulary_meaning_id
    FROM vocab.study_cards candidate
    LEFT JOIN vocab.user_vocabulary_meanings mapped
      ON mapped.user_vocabulary_id=candidate.user_vocabulary_id
     AND mapped.vocabulary_meaning_id=candidate.vocabulary_meaning_id
    WHERE candidate.user_vocabulary_id=uv.id AND candidate.user_id=uv.user_id
      AND candidate.card_type='RECALL_MEANING'
    ORDER BY (COALESCE(mapped.selected,false) AND COALESCE(mapped.is_primary,false)) DESC,
             COALESCE(mapped.selected,false) DESC,candidate.enabled DESC,
             (candidate.vocabulary_meaning_id IS NULL) DESC,candidate.created_at,candidate.id
    LIMIT 1
) sc ON true
LEFT JOIN vocab.review_schedules rs ON rs.card_id=sc.id AND rs.user_id=uv.user_id
LEFT JOIN LATERAL (
    SELECT vm.meaning_text
    FROM vocab.vocabulary_meanings vm
    LEFT JOIN vocab.user_vocabulary_meanings uvm
      ON uvm.vocabulary_meaning_id=vm.id AND uvm.user_vocabulary_id=uv.id
    WHERE vm.vocabulary_item_id=vi.id AND vm.meaning_language_code=uv.translation_language_code
    ORDER BY (COALESCE(uvm.selected,false) AND COALESCE(uvm.is_primary,false)) DESC,
             COALESCE(uvm.selected,false) DESC,vm.position,vm.id
    LIMIT 1
) primary_meaning ON true
LEFT JOIN LATERAL (
    SELECT string_agg(t.name,E'\x1f' ORDER BY t.normalized_name) AS tag_list
    FROM vocab.user_vocabulary_tags uvt
    JOIN vocab.tags t ON t.id=uvt.tag_id
    WHERE uvt.user_vocabulary_id=uv.id AND t.user_id=uv.user_id
) tags ON true
WHERE uv.user_id=:'user_id'::uuid AND uv.status='ACTIVE'
ORDER BY uv.last_saved_at DESC,uv.id DESC
LIMIT 21 OFFSET 0;

\echo '=== vocabulary_detail_base ==='
EXPLAIN (ANALYZE, BUFFERS, SETTINGS, SUMMARY)
SELECT uv.id,uv.vocabulary_item_id,vi.display_text,vi.normalized_text,vi.lemma,
       sc.id AS card_id,rs.due_at,rs.version,rs.state,rs.introduced_at,ve.status,tags.tag_list
FROM vocab.user_vocabularies uv
JOIN vocab.vocabulary_items vi ON vi.id=uv.vocabulary_item_id
LEFT JOIN LATERAL (
    SELECT candidate.id,candidate.vocabulary_meaning_id
    FROM vocab.study_cards candidate
    LEFT JOIN vocab.user_vocabulary_meanings mapped
      ON mapped.user_vocabulary_id=candidate.user_vocabulary_id
     AND mapped.vocabulary_meaning_id=candidate.vocabulary_meaning_id
    WHERE candidate.user_vocabulary_id=uv.id AND candidate.user_id=uv.user_id
      AND candidate.card_type='RECALL_MEANING'
    ORDER BY (COALESCE(mapped.selected,false) AND COALESCE(mapped.is_primary,false)) DESC,
             COALESCE(mapped.selected,false) DESC,candidate.enabled DESC,
             (candidate.vocabulary_meaning_id IS NULL) DESC,candidate.created_at,candidate.id
    LIMIT 1
) sc ON true
LEFT JOIN vocab.review_schedules rs ON rs.card_id=sc.id AND rs.user_id=uv.user_id
LEFT JOIN vocab.vocabulary_enrichments ve
  ON ve.vocabulary_item_id=vi.id AND ve.translation_language_code=uv.translation_language_code
LEFT JOIN LATERAL (
    SELECT string_agg(t.name,E'\x1f' ORDER BY t.normalized_name,t.id) AS tag_list
    FROM vocab.user_vocabulary_tags uvt
    JOIN vocab.tags t ON t.id=uvt.tag_id
    WHERE uvt.user_vocabulary_id=uv.id AND t.user_id=uv.user_id
) tags ON true
WHERE uv.id=:'detail_id'::uuid AND uv.user_id=:'user_id'::uuid
LIMIT 1;
