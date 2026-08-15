import test from "node:test";
import assert from "node:assert/strict";
import { progressViewHTML, settingsViewHTML } from "../lib/app-secondary-views.js";
import { initializeI18n } from "../lib/i18n.js";

test("progress view renders an actionable clear state, retention context, and accessible workload", () => {
  const html = progressViewHTML({
    timezone: '<img src=x onerror="bad">',
    remembered_rate_30d: 0.75,
    remembered_reviews_30d: 3,
    total_reviews_30d: 4,
    reviews_today: 4,
    due_now: 0,
    new_waiting: 5,
    new_daily_limit: 3,
    today_plan: { completed_reviews: 4, introduced_new: 0, remaining_reviews: 2, planned_new: 3, completed: 4, total: 9 },
    workload: [{ date: "2026-08-10", count: 2, planned_new: 3 }, { date: "2026-08-11", count: 4, planned_new: 2 }]
  });
  assert.match(html, /75%/);
  assert.match(html, /3 of 4 scored reviews were Good or Easy/);
  assert.match(html, /3 new words planned today/);
  assert.match(html, /See today’s plan/);
  assert.match(html, /Scored attempts/);
  assert.match(html, /Vocabulary health/);
  assert.match(html, /6 reviews scheduled · 5 new words planned/);
  assert.doesNotMatch(html, /New waiting/);
  assert.match(html, /Next: 2 reviews \+ 3 new · Today/);
  assert.match(html, /Today: 4 of 9 study items completed; 2 reviews and 3 new words remain/);
  assert.match(html, />4\/9</);
  assert.match(html, /workload-bar-completed" style="height:44%"/);
  assert.match(html, /Tue: 4 reviews/);
  assert.doesNotMatch(html, /<img src=x/);
  assert.equal((html.match(/class="workload-day(?: |")/g) || []).length, 2);
});

test("progress view puts New words into the seven-day plan without inventing review dates", () => {
  const html = progressViewHTML({
    due_now: 0,
    new_waiting: 8,
    new_daily_limit: 3,
    workload: [
      { date: "2026-08-10", count: 0, planned_new: 3 },
      { date: "2026-08-11", count: 0, planned_new: 3 },
      { date: "2026-08-12", count: 0, planned_new: 2 }
    ]
  });
  assert.match(html, /8 new words planned/);
  assert.match(html, /3 new words planned today/);
  assert.doesNotMatch(html, /New waiting/);
  assert.doesNotMatch(html, /beyond this 7-day plan/);
});

test("progress view does not inflate Today progress from repeated review attempts", () => {
  const html = progressViewHTML({
    reviews_today: 31,
    new_today: 10,
    today_plan: { completed_cards: 9, remaining_cards: 1, completed_reviews: 9, introduced_new: 10, remaining_reviews: 1, planned_new: 0, completed: 9, total: 10 },
    workload: [{ date: "2026-08-15", count: 1, planned_new: 0 }]
  });
  assert.match(html, />9\/10</);
  assert.match(html, /workload-bar-completed" style="height:90%"/);
  assert.doesNotMatch(html, />31\/32</);
});

test("progress view marks Today complete while keeping the completed workload visible", () => {
  const html = progressViewHTML({
    reviews_today: 10,
    new_today: 3,
    today_plan: { completed_reviews: 7, introduced_new: 3, remaining_reviews: 0, planned_new: 0, completed: 10, total: 10 },
    workload: [{ date: "2026-08-10", count: 0, planned_new: 0 }]
  });
  assert.match(html, /class="workload-day is-today has-progress is-complete"/);
  assert.match(html, />Done</);
  assert.match(html, /Done today/);
  assert.match(html, /workload-bar-completed" style="height:100%"/);
  assert.doesNotMatch(html, /workload-bar is-empty/);
});

test("progress view only calls out New backlog that exceeds seven-day capacity", () => {
  const html = progressViewHTML({
    due_now: 0,
    new_waiting: 10,
    new_daily_limit: 1,
    workload: Array.from({ length: 7 }, (_, index) => ({ date: `2026-08-${10 + index}`, count: 0, planned_new: 1 }))
  });
  assert.match(html, /7 new words planned/);
  assert.match(html, /3 more New words are beyond this 7-day plan/);
});

test("progress view prioritizes due reviews when work is waiting", () => {
  const html = progressViewHTML({ due_now: 3, workload: [{ date: "2026-08-10", count: 1 }] });
  assert.match(html, /3 reviews are ready/);
  assert.match(html, /href="#\/review">Review now/);
  assert.doesNotMatch(html, /All caught up/);
});

test("Vietnamese locale renders Progress and Settings without changing learning-language fields", async () => {
  await initializeI18n({ preference: "vi", browserLocales: [], root: null });
  const progress = progressViewHTML({ timezone: "Asia/Saigon", reviews_today: 3, due_now: 0, workload: [] });
  assert.match(progress, /Tiến độ/);
  assert.match(progress, /Lịch học sắp tới/);
  const settings = settingsViewHTML(
    { preferred_source_language: "en", preferred_target_language: "vi", new_cards_per_day: 10, review_goal_per_day: 30 },
    { timezone: "Asia/Saigon" },
    { uiLocale: "vi", themeMode: "system" }
  );
  assert.match(settings, /Ngôn ngữ giao diện/);
  assert.match(settings, /name="preferred_source_language"/);
  assert.match(settings, /name="preferred_target_language"/);
  await initializeI18n({ preference: "en", browserLocales: [], root: null });
});

test("settings shows password creation only for passwordless accounts", () => {
  const passwordless = settingsViewHTML({}, {}, {}, { hasPassword: false });
  assert.match(passwordless, /Sign-in & security/);
  assert.match(passwordless, /id="password-setup-form"/);
  assert.match(passwordless, /name="new_password"[^>]*autocomplete="new-password"/);
  assert.match(passwordless, /name="confirm_password"[^>]*autocomplete="new-password"/);
  assert.match(passwordless, /SSO only/);

  const configured = settingsViewHTML({}, {}, {}, { hasPassword: true });
  assert.match(configured, /Password enabled/);
  assert.doesNotMatch(configured, /id="password-setup-form"/);
  assert.match(configured, /id="password-change-form"/);
  assert.match(configured, /name="current_password"[^>]*autocomplete="current-password"/);
  assert.match(configured, /name="new_password"[^>]*autocomplete="new-password"/);
  assert.match(configured, />Change password</);
});

test("settings view preserves safe privacy defaults and adaptive opt-out state", () => {
  const html = settingsViewHTML(
    { new_cards_per_day: 8, review_goal_per_day: 25, adaptive_cards_enabled: false },
    { enabled: true, timezone: "Asia/Bangkok" },
    { smartCaptureEnabled: false, savePageUrl: false, savePageTitle: true, saveContext: false, themeMode: "dark", uiLocale: "vi" }
  );
  assert.match(html, /name="new_cards_per_day"[^>]*value="8"/);
  assert.doesNotMatch(html, /name="adaptive_cards_enabled"[^>]*checked/);
  assert.doesNotMatch(html, /name="save_page_url"[^>]*checked/);
  assert.match(html, /name="save_page_title"[^>]*checked/);
  assert.doesNotMatch(html, /name="save_context"[^>]*checked/);
  assert.match(html, /name="theme_mode"[^>]*value="dark"[^>]*checked/);
  assert.match(html, /name="ui_locale"[\s\S]*value="vi" selected/);
  assert.match(html, /Appearance/);
  assert.match(html, /settings-layout/);
  assert.match(html, /settings-preference-grid/);
  assert.match(html, /Notifications & capture/);
  assert.match(html, /settings-disclosure/);
  assert.match(html, /Capture privacy/);
  assert.match(html, /id="settings-save-bar" class="settings-save" hidden/);
  assert.match(html, /id="settings-discard" class="secondary" type="button">Discard/);
  assert.match(html, /type="submit" disabled>Save changes/);
});
