import test from "node:test";
import assert from "node:assert/strict";
import { progressViewHTML, settingsViewHTML } from "../lib/app-secondary-views.js";
import { initializeI18n } from "../lib/i18n.js";

test("progress view renders bounded workload and escapes server text", () => {
  const html = progressViewHTML({
    timezone: '<img src=x onerror="bad">',
    remembered_rate_30d: 0.75,
    reviews_today: 4,
    workload: [{ date: "2026-08-10", count: 2 }, { date: "2026-08-11", count: 4 }]
  });
  assert.match(html, /75%/);
  assert.match(html, /Reviews today/);
  assert.match(html, /Due now/);
  assert.match(html, /Vocabulary health/);
  assert.match(html, /Mon: 2 reviews/);
  assert.doesNotMatch(html, /<img src=x/);
  assert.equal((html.match(/workload-day/g) || []).length, 2);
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
