#!/usr/bin/env bash
set -euo pipefail

: "${VADE_RUNTIME_BASE_URL:?VADE_RUNTIME_BASE_URL is required}"
: "${VADE_RUNTIME_EMAIL:?VADE_RUNTIME_EMAIL is required}"
: "${VADE_RUNTIME_CREDENTIAL:?VADE_RUNTIME_CREDENTIAL is required}"
: "${VADE_RUNTIME_DIR:?VADE_RUNTIME_DIR is required}"

request() {
  local name="$1"; shift
  local out="$VADE_RUNTIME_DIR/${name}.json"
  local code
  code=$(curl -sS -o "$out" -w '%{http_code}' "$@")
  printf '%-18s http=%s\n' "$name" "$code"
  if [[ ! "$code" =~ ^2 ]]; then
    cat "$out" >&2
    echo >&2
    return 1
  fi
}

request live "$VADE_RUNTIME_BASE_URL/actuator/live"
[[ "$(jq -r '.data.status' "$VADE_RUNTIME_DIR/live.json")" == "UP" ]]
request ready "$VADE_RUNTIME_BASE_URL/actuator/ready"
[[ "$(jq -r '.data.status' "$VADE_RUNTIME_DIR/ready.json")" == "UP" ]]
[[ "$(jq -r '.data.components.migrations.status' "$VADE_RUNTIME_DIR/ready.json")" == "UP" ]]
request health "$VADE_RUNTIME_BASE_URL/actuator/health"
[[ "$(jq -r '.data.status' "$VADE_RUNTIME_DIR/health.json")" == "UP" ]]
request metrics "$VADE_RUNTIME_BASE_URL/actuator/metrics"
[[ "$(jq -r '.data.requests_total' "$VADE_RUNTIME_DIR/metrics.json")" -ge 3 ]]
[[ "$(jq -r '.data.database.max_open_connections' "$VADE_RUNTIME_DIR/metrics.json")" -gt 0 ]]
[[ "$(jq -r '.data.database.open_connections' "$VADE_RUNTIME_DIR/metrics.json")" -ge 1 ]]
[[ "$(jq -r '.data.database.wait_count' "$VADE_RUNTIME_DIR/metrics.json")" -ge 0 ]]
request sso_providers "$VADE_RUNTIME_BASE_URL/v1/auth/sso/providers"
[[ "$(jq -r '.data.google' "$VADE_RUNTIME_DIR/sso_providers.json")" == "false" ]]
[[ "$(jq -r '.data.apple' "$VADE_RUNTIME_DIR/sso_providers.json")" == "false" ]]
[[ "$(jq -r '.data.enrichment.provider' "$VADE_RUNTIME_DIR/metrics.json")" == "dictionaryapi+wiktionary" ]]
[[ "$(jq -r '.data.enrichment.enrich_requests' "$VADE_RUNTIME_DIR/metrics.json")" -ge 0 ]]

unauth_code=$(curl -sS -o "$VADE_RUNTIME_DIR/unauthorized.json" -w '%{http_code}' "$VADE_RUNTIME_BASE_URL/v1/reviews/due")
printf '%-18s http=%s\n' unauthorized_due "$unauth_code"
[[ "$unauth_code" == "401" ]]

request signup -X POST "$VADE_RUNTIME_BASE_URL/v1/auth/signup" \
  -H 'Content-Type: application/json' \
  --data "$(jq -nc --arg email "$VADE_RUNTIME_EMAIL" --arg credential "$VADE_RUNTIME_CREDENTIAL" '{display_name:"Runtime Gate",email:$email,password:$credential,gender:"UNKNOWN",country_code:"VN",language_code:"vi"}')"

request signin -X POST "$VADE_RUNTIME_BASE_URL/v1/auth/signin" \
  -H 'Content-Type: application/json' \
  --data "$(jq -nc --arg email "$VADE_RUNTIME_EMAIL" --arg credential "$VADE_RUNTIME_CREDENTIAL" '{email:$email,password:$credential,idfa:"runtime-http-profile"}')"
access=$(jq -r '.data.access_token' "$VADE_RUNTIME_DIR/signin.json")
refresh=$(jq -r '.data.refresh_token' "$VADE_RUNTIME_DIR/signin.json")
session_id=$(jq -r '.data.session_id' "$VADE_RUNTIME_DIR/signin.json")
[[ -n "$access" && "$access" != null && -n "$refresh" && "$refresh" != null && -n "$session_id" && "$session_id" != null ]]

request sessions "$VADE_RUNTIME_BASE_URL/v1/auth/sessions" -H "Authorization: Bearer $access"
[[ "$(jq -r --arg id "$session_id" '.data.items[] | select(.id==$id) | .active' "$VADE_RUNTIME_DIR/sessions.json")" == "true" ]]

original_refresh="$refresh"
request refresh -X POST "$VADE_RUNTIME_BASE_URL/v1/auth/refresh" -H "Authorization: Bearer $refresh"
access=$(jq -r '.data.access_token' "$VADE_RUNTIME_DIR/refresh.json")
refresh=$(jq -r '.data.refresh_token' "$VADE_RUNTIME_DIR/refresh.json")
[[ -n "$access" && "$access" != null && -n "$refresh" && "$refresh" != null && "$refresh" != "$original_refresh" ]]

# The token replaced by the latest rotation is accepted once more within the
# grace window (a response lost in transit); that rotates again.
grace_code=$(curl -sS -o "$VADE_RUNTIME_DIR/refresh_grace.json" -w '%{http_code}' -X POST "$VADE_RUNTIME_BASE_URL/v1/auth/refresh" -H "Authorization: Bearer $original_refresh")
printf '%-18s http=%s\n' refresh_grace "$grace_code"
[[ "$grace_code" == "200" ]]
refresh=$(jq -r '.data.refresh_token' "$VADE_RUNTIME_DIR/refresh_grace.json")
# Now two rotations old: reuse is theft and revokes the session.
reuse_code=$(curl -sS -o "$VADE_RUNTIME_DIR/refresh_reuse.json" -w '%{http_code}' -X POST "$VADE_RUNTIME_BASE_URL/v1/auth/refresh" -H "Authorization: Bearer $original_refresh")
printf '%-18s http=%s\n' refresh_reuse "$reuse_code"
[[ "$reuse_code" == "401" ]]
revoked_current_code=$(curl -sS -o "$VADE_RUNTIME_DIR/refresh_revoked.json" -w '%{http_code}' -X POST "$VADE_RUNTIME_BASE_URL/v1/auth/refresh" -H "Authorization: Bearer $refresh")
printf '%-18s http=%s\n' refresh_revoked "$revoked_current_code"
[[ "$revoked_current_code" == "401" ]]

request signin_recover -X POST "$VADE_RUNTIME_BASE_URL/v1/auth/signin" \
  -H 'Content-Type: application/json' \
  --data "$(jq -nc --arg email "$VADE_RUNTIME_EMAIL" --arg credential "$VADE_RUNTIME_CREDENTIAL" '{email:$email,password:$credential,idfa:"runtime-http-profile",client_type:"HTTP_GATE"}')"
access=$(jq -r '.data.access_token' "$VADE_RUNTIME_DIR/signin_recover.json")
refresh=$(jq -r '.data.refresh_token' "$VADE_RUNTIME_DIR/signin_recover.json")
[[ -n "$access" && "$access" != null && -n "$refresh" && "$refresh" != null ]]

installation_key=$(cat /proc/sys/kernel/random/uuid)
request client -X POST "$VADE_RUNTIME_BASE_URL/v1/clients/register" \
  -H "Authorization: Bearer $access" -H 'Content-Type: application/json' \
  --data "$(jq -nc --arg key "$installation_key" '{installation_key:$key,client_type:"CHROME_EXTENSION",timezone:"Asia/Bangkok",notifications_enabled:true,metadata:{runtime_gate:true}}')"
installation_id=$(jq -r '.data.id' "$VADE_RUNTIME_DIR/client.json")
[[ -n "$installation_id" && "$installation_id" != null ]]

capture_id=$(cat /proc/sys/kernel/random/uuid)
captured_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
capture_body=$(jq -nc \
  --arg capture_id "$capture_id" --arg installation_id "$installation_id" --arg captured_at "$captured_at" \
  '{client_capture_id:$capture_id,installation_id:$installation_id,source_language:"en",translation_language:"vi",item_type:"WORD",text:"RuntimeGate",custom_meaning:"runtime meaning",source_type:"WEB",page_url:"https://example.com/runtime",page_title:"Runtime Gate",context_sentence:"RuntimeGate validates the integrated flow.",anchor_data:{start_offset:0,end_offset:11},metadata:{runtime_gate:true},captured_at:$captured_at}')

request capture -X POST "$VADE_RUNTIME_BASE_URL/v1/vocabulary/captures" \
  -H "Authorization: Bearer $access" -H 'Content-Type: application/json' --data "$capture_body"
card_id=$(jq -r '.data.card_id' "$VADE_RUNTIME_DIR/capture.json")
user_vocabulary_id=$(jq -r '.data.user_vocabulary_id' "$VADE_RUNTIME_DIR/capture.json")
schedule_version=$(jq -r '.data.schedule_version' "$VADE_RUNTIME_DIR/capture.json")
[[ "$schedule_version" == "1" ]]

request capture_retry -X POST "$VADE_RUNTIME_BASE_URL/v1/vocabulary/captures" \
  -H "Authorization: Bearer $access" -H 'Content-Type: application/json' --data "$capture_body"
[[ "$(jq -r '.data.idempotent_replay' "$VADE_RUNTIME_DIR/capture_retry.json")" == "true" ]]
[[ "$(jq -r '.data.save_count' "$VADE_RUNTIME_DIR/capture_retry.json")" == "1" ]]

request vocabulary "$VADE_RUNTIME_BASE_URL/v1/vocabulary?limit=20" -H "Authorization: Bearer $access"
[[ "$(jq '.data.items|length' "$VADE_RUNTIME_DIR/vocabulary.json")" == "1" ]]

request library_search "$VADE_RUNTIME_BASE_URL/v1/library?q=runtimegate&learning_state=NEW&limit=20" -H "Authorization: Bearer $access"
[[ "$(jq '.data.items|length' "$VADE_RUNTIME_DIR/library_search.json")" == "1" ]]
library_version=$(jq -r '.data.items[0].version' "$VADE_RUNTIME_DIR/library_search.json")
[[ "$library_version" == "1" ]]

request library_update -X PATCH "$VADE_RUNTIME_BASE_URL/v1/vocabulary/$user_vocabulary_id" \
  -H "Authorization: Bearer $access" -H 'Content-Type: application/json' \
  --data "$(jq -nc --argjson version "$library_version" '{version:$version,favorite:true,personal_note:"runtime note",tags:["Runtime","News"]}')"
library_version_2=$(jq -r '.data.version' "$VADE_RUNTIME_DIR/library_update.json")
[[ "$library_version_2" == "2" ]]
[[ "$(jq -r '.data.favorite' "$VADE_RUNTIME_DIR/library_update.json")" == "true" ]]
[[ "$(jq -r '.data.tags|sort|join(",")' "$VADE_RUNTIME_DIR/library_update.json")" == "News,Runtime" ]]

request library_favorite "$VADE_RUNTIME_BASE_URL/v1/library?favorite=true&tag=runtime&limit=20" -H "Authorization: Bearer $access"
[[ "$(jq '.data.items|length' "$VADE_RUNTIME_DIR/library_favorite.json")" == "1" ]]

stale_code=$(curl -sS -o "$VADE_RUNTIME_DIR/library_stale.json" -w '%{http_code}' -X PATCH "$VADE_RUNTIME_BASE_URL/v1/vocabulary/$user_vocabulary_id" \
  -H "Authorization: Bearer $access" -H 'Content-Type: application/json' \
  --data "$(jq -nc --argjson version "$library_version" '{version:$version,favorite:false}')")
printf '%-18s http=%s\n' library_stale "$stale_code"
[[ "$stale_code" == "409" ]]
[[ "$(jq -r '.meta.message // .message // .error // empty' "$VADE_RUNTIME_DIR/library_stale.json")" == "VOCAB_LIBRARY_CONFLICT" || "$(jq -r '.data.message // empty' "$VADE_RUNTIME_DIR/library_stale.json")" == "VOCAB_LIBRARY_CONFLICT" ]]

request library_archive -X PATCH "$VADE_RUNTIME_BASE_URL/v1/vocabulary/$user_vocabulary_id" \
  -H "Authorization: Bearer $access" -H 'Content-Type: application/json' \
  --data "$(jq -nc --argjson version "$library_version_2" '{version:$version,status:"ARCHIVED"}')"
library_version_3=$(jq -r '.data.version' "$VADE_RUNTIME_DIR/library_archive.json")
request library_active_empty "$VADE_RUNTIME_BASE_URL/v1/library?status=ACTIVE&limit=20" -H "Authorization: Bearer $access"
[[ "$(jq '.data.items|length' "$VADE_RUNTIME_DIR/library_active_empty.json")" == "0" ]]
request library_archived "$VADE_RUNTIME_BASE_URL/v1/library?status=ARCHIVED&limit=20" -H "Authorization: Bearer $access"
[[ "$(jq '.data.items|length' "$VADE_RUNTIME_DIR/library_archived.json")" == "1" ]]
request library_restore -X PATCH "$VADE_RUNTIME_BASE_URL/v1/vocabulary/$user_vocabulary_id" \
  -H "Authorization: Bearer $access" -H 'Content-Type: application/json' \
  --data "$(jq -nc --argjson version "$library_version_3" '{version:$version,status:"ACTIVE"}')"

request due "$VADE_RUNTIME_BASE_URL/v1/reviews/due?limit=20" -H "Authorization: Bearer $access"
[[ "$(jq '.data.items|length' "$VADE_RUNTIME_DIR/due.json")" == "0" ]]

request home "$VADE_RUNTIME_BASE_URL/v1/home" -H "Authorization: Bearer $access"
[[ "$(jq -r '.data.due_count' "$VADE_RUNTIME_DIR/home.json")" == "0" ]]
[[ "$(jq -r '.data.new_available' "$VADE_RUNTIME_DIR/home.json")" == "1" ]]

practice_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
request practice_event -X POST "$VADE_RUNTIME_BASE_URL/v1/practice/events" \
  -H "Authorization: Bearer $access" -H 'Content-Type: application/json' \
  --data "$(jq -nc --arg occurred_at "$practice_at" '{domain:"GRAMMAR",activity:"MULTIPLE_CHOICE",target_key:"present-perfect",contrast_key:"past-simple",correct:false,duration_ms:700,occurred_at:$occurred_at,metadata:{exercise_id:"runtime-grammar"}}')"
[[ "$(jq -r '.data.recorded' "$VADE_RUNTIME_DIR/practice_event.json")" == "true" ]]
request practice_mistakes "$VADE_RUNTIME_BASE_URL/v1/practice/mistakes?domain=GRAMMAR&limit=10" -H "Authorization: Bearer $access"
[[ "$(jq -r '.data.items[0].target_key' "$VADE_RUNTIME_DIR/practice_mistakes.json")" == "present-perfect" ]]
[[ "$(jq -r '.data.items[0].mistakes' "$VADE_RUNTIME_DIR/practice_mistakes.json")" == "1" ]]
[[ "$(jq -r '.data.items[0].accuracy' "$VADE_RUNTIME_DIR/practice_mistakes.json")" == "0" ]]

request learning_preferences "$VADE_RUNTIME_BASE_URL/v1/learning-preferences" -H "Authorization: Bearer $access"
[[ "$(jq -r '.data.productive_recall_enabled' "$VADE_RUNTIME_DIR/learning_preferences.json")" == "true" ]]
[[ "$(jq -r '.data.typing_practice_enabled' "$VADE_RUNTIME_DIR/learning_preferences.json")" == "false" ]]
[[ "$(jq -r '.data.adaptive_cards_enabled' "$VADE_RUNTIME_DIR/learning_preferences.json")" == "true" ]]
request learning_preferences_update -X PATCH "$VADE_RUNTIME_BASE_URL/v1/learning-preferences" \
  -H "Authorization: Bearer $access" -H 'Content-Type: application/json' \
  --data '{"new_cards_per_day":12,"preferred_pronunciation_locale":"en-GB","desired_retention":0.92,"typing_practice_enabled":true,"adaptive_cards_enabled":false}'
[[ "$(jq -r '.data.new_cards_per_day' "$VADE_RUNTIME_DIR/learning_preferences_update.json")" == "12" ]]
[[ "$(jq -r '.data.preferred_pronunciation_locale' "$VADE_RUNTIME_DIR/learning_preferences_update.json")" == "en-GB" ]]
[[ "$(jq -r '.data.typing_practice_enabled' "$VADE_RUNTIME_DIR/learning_preferences_update.json")" == "true" ]]
[[ "$(jq -r '.data.adaptive_cards_enabled' "$VADE_RUNTIME_DIR/learning_preferences_update.json")" == "false" ]]

request study_queue "$VADE_RUNTIME_BASE_URL/v1/study/queue?limit=20" -H "Authorization: Bearer $access"
[[ "$(jq '.data.items|length' "$VADE_RUNTIME_DIR/study_queue.json")" == "1" ]]
[[ "$(jq -r '.data.items[0].card_id' "$VADE_RUNTIME_DIR/study_queue.json")" == "$card_id" ]]
[[ "$(jq -r '.data.items[0].is_new' "$VADE_RUNTIME_DIR/study_queue.json")" == "true" ]]

request previews "$VADE_RUNTIME_BASE_URL/v1/reviews/$card_id/previews" -H "Authorization: Bearer $access"
[[ "$(jq '.data.items|length' "$VADE_RUNTIME_DIR/previews.json")" == "4" ]]
[[ "$(jq -r '.data.items[2].rating' "$VADE_RUNTIME_DIR/previews.json")" == "3" ]]

review_id=$(cat /proc/sys/kernel/random/uuid)
reviewed_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
review_body=$(jq -nc \
  --arg review_id "$review_id" --arg installation_id "$installation_id" --arg reviewed_at "$reviewed_at" --argjson schedule_version "$schedule_version" \
  '{client_review_id:$review_id,installation_id:$installation_id,rating:3,reviewed_at:$reviewed_at,schedule_version:$schedule_version,duration_ms:850,response_data:{runtime_gate:true}}')

request answer -X POST "$VADE_RUNTIME_BASE_URL/v1/reviews/$card_id/answer" \
  -H "Authorization: Bearer $access" -H 'Content-Type: application/json' --data "$review_body"
[[ "$(jq -r '.data.schedule_version' "$VADE_RUNTIME_DIR/answer.json")" == "2" ]]

request answer_retry -X POST "$VADE_RUNTIME_BASE_URL/v1/reviews/$card_id/answer" \
  -H "Authorization: Bearer $access" -H 'Content-Type: application/json' --data "$review_body"
[[ "$(jq -r '.data.idempotent_replay' "$VADE_RUNTIME_DIR/answer_retry.json")" == "true" ]]
[[ "$(jq -r '.data.schedule_version' "$VADE_RUNTIME_DIR/answer_retry.json")" == "2" ]]

request detail_after_review "$VADE_RUNTIME_BASE_URL/v1/vocabulary/$user_vocabulary_id" -H "Authorization: Bearer $access"
[[ "$(jq -r '.data.learning.cards[] | select(.card_type=="RECALL_MEANING") | .last_review_at != null' "$VADE_RUNTIME_DIR/detail_after_review.json")" == "true" ]]
[[ "$(jq -r '.data.learning.cards[] | select(.card_type=="RECALL_MEANING") | (.history|length)' "$VADE_RUNTIME_DIR/detail_after_review.json")" == "1" ]]
[[ "$(jq -r '.data.learning.cards[] | select(.card_type=="RECALL_MEANING") | .history[0].rating' "$VADE_RUNTIME_DIR/detail_after_review.json")" == "3" ]]

request progress "$VADE_RUNTIME_BASE_URL/v1/progress/overview" -H "Authorization: Bearer $access"
[[ "$(jq -r '.data.reviews_today' "$VADE_RUNTIME_DIR/progress.json")" == "1" ]]
[[ "$(jq -r '.data.reviews_7d' "$VADE_RUNTIME_DIR/progress.json")" == "1" ]]
[[ "$(jq -r '.data.new_today' "$VADE_RUNTIME_DIR/progress.json")" == "1" ]]
[[ "$(jq -r '.data.active_words' "$VADE_RUNTIME_DIR/progress.json")" == "1" ]]
[[ "$(jq -r '.data.remembered_rate_30d' "$VADE_RUNTIME_DIR/progress.json")" == "1" ]]
[[ "$(jq '.data.workload|length' "$VADE_RUNTIME_DIR/progress.json")" == "7" ]]

request next_due "$VADE_RUNTIME_BASE_URL/v1/reviews/next-due" -H "Authorization: Bearer $access"
next_due=$(jq -r '.data.due_at' "$VADE_RUNTIME_DIR/next_due.json")
[[ -n "$next_due" && "$next_due" != null ]]

for suffix in PageA PageB; do
  paging_capture_id=$(cat /proc/sys/kernel/random/uuid)
  paging_captured_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  request "library_capture_${suffix}" -X POST "$VADE_RUNTIME_BASE_URL/v1/vocabulary/captures" \
    -H "Authorization: Bearer $access" -H 'Content-Type: application/json' \
    --data "$(jq -nc --arg capture_id "$paging_capture_id" --arg installation_id "$installation_id" --arg captured_at "$paging_captured_at" --arg text "Runtime${suffix}" '{client_capture_id:$capture_id,installation_id:$installation_id,source_language:"en",translation_language:"vi",item_type:"WORD",text:$text,source_type:"MANUAL",anchor_data:{},metadata:{runtime_paging:true},captured_at:$captured_at}')"
done

request library_page_1 "$VADE_RUNTIME_BASE_URL/v1/library?status=ACTIVE&sort=recent&limit=1" -H "Authorization: Bearer $access"
[[ "$(jq -r '.data.total' "$VADE_RUNTIME_DIR/library_page_1.json")" == "3" ]]
page_1_id=$(jq -r '.data.items[0].id' "$VADE_RUNTIME_DIR/library_page_1.json")
library_cursor=$(jq -r '.data.next_cursor' "$VADE_RUNTIME_DIR/library_page_1.json")
[[ -n "$library_cursor" && "$library_cursor" != null ]]
request library_page_2 --get "$VADE_RUNTIME_BASE_URL/v1/library" \
  -H "Authorization: Bearer $access" \
  --data-urlencode 'status=ACTIVE' --data-urlencode 'sort=recent' --data-urlencode 'limit=1' --data-urlencode "cursor=$library_cursor"
[[ "$(jq -r '.data.total' "$VADE_RUNTIME_DIR/library_page_2.json")" == "3" ]]
page_2_id=$(jq -r '.data.items[0].id' "$VADE_RUNTIME_DIR/library_page_2.json")
[[ -n "$page_2_id" && "$page_2_id" != "$page_1_id" ]]
invalid_cursor_code=$(curl -sS -o "$VADE_RUNTIME_DIR/library_cursor_invalid.json" -w '%{http_code}' --get "$VADE_RUNTIME_BASE_URL/v1/library" \
  -H "Authorization: Bearer $access" \
  --data-urlencode 'status=ACTIVE' --data-urlencode 'sort=alpha' --data-urlencode 'limit=1' --data-urlencode "cursor=$library_cursor")
printf '%-18s http=%s\n' library_cursor_bad "$invalid_cursor_code"
[[ "$invalid_cursor_code" == "400" ]]

request logout -X POST "$VADE_RUNTIME_BASE_URL/v1/auth/logout" -H "Authorization: Bearer $refresh"
logout_refresh_code=$(curl -sS -o "$VADE_RUNTIME_DIR/logout_refresh.json" -w '%{http_code}' -X POST "$VADE_RUNTIME_BASE_URL/v1/auth/refresh" -H "Authorization: Bearer $refresh")
printf '%-18s http=%s\n' logout_refresh "$logout_refresh_code"
[[ "$logout_refresh_code" == "401" ]]

echo "PUBLIC_RUNTIME_HTTP_GATE=PASS card=$card_id version=2 next_due=$next_due auth_v2=rotation+reuse+logout"
