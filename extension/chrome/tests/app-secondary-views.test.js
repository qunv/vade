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
    workload: [{ date: "2026-08-10", count: 2 }, { date: "2026-08-11", count: 4 }]
  });
  assert.match(html, /75%/);
  assert.match(html, /3 of 4 scored reviews were Good or Easy/);
  assert.match(html, /All caught up/);
  assert.match(html, /See today’s plan/);
  assert.match(html, /Reviews today/);
  assert.match(html, /Vocabulary health/);
  assert.match(html, /Today: 2 reviews/);
  assert.match(html, /Tue: 4 reviews/);
  assert.doesNotMatch(html, /<img src=x/);
  assert.equal((html.match(/workload-day/g) || []).length, 2);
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
  assert.match(progress, /Lịch ôn sắp tới/);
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
  assert.match(html, /settings-disclosure/);
  assert.match(html, /Capture privacy/);
  assert.match(html, /type="submit" disabled>Save changes/);
});
