import test from "node:test";
import assert from "node:assert/strict";
import { progressViewHTML, settingsViewHTML } from "../lib/app-secondary-views.js";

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
