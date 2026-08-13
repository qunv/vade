export async function renderProgressView({ view, send }) {
  const progress = await send("progress.overview");
  view.innerHTML = progressViewHTML(progress);
}

export async function renderSettingsView({ view, send, showToast }) {
  const [learning, reminder, local] = await Promise.all([
    send("learning.preferences.get"),
    send("reminder.preferences.get"),
    send("settings.get")
  ]);
  view.innerHTML = settingsViewHTML(learning, reminder, local);
  const form = document.getElementById("full-settings");
  const saveButton = form.querySelector('button[type="submit"]');
  const saveState = document.getElementById("settings-save-state");
  form.elements.preferred_pronunciation_locale.value = learning.preferred_pronunciation_locale || "en-US";
  const markDirty = () => {
    saveButton.disabled = false;
    saveState.textContent = "Unsaved changes";
    saveState.className = "settings-save-state dirty";
  };
  form.addEventListener("input", markDirty);
  form.addEventListener("change", markDirty);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    saveButton.disabled = true;
    saveButton.textContent = "Saving…";
    saveState.textContent = "Saving changes…";
    saveState.className = "settings-save-state saving";
    let saved = false;
    try {
      await ensureSmartCapturePermission(form.elements.smart_capture_enabled.checked);
      await Promise.all([
        send("learning.preferences.save", { patch: {
          new_cards_per_day: Number(data.get("new_cards_per_day")), review_goal_per_day: Number(data.get("review_goal_per_day")),
          preferred_source_language: data.get("preferred_source_language"), preferred_target_language: data.get("preferred_target_language"),
          preferred_pronunciation_locale: data.get("preferred_pronunciation_locale"), desired_retention: Number(data.get("desired_retention")),
          auto_play_pronunciation: form.elements.auto_play_pronunciation.checked,
          productive_recall_enabled: form.elements.productive_recall_enabled.checked, cloze_practice_enabled: form.elements.cloze_practice_enabled.checked,
          listening_practice_enabled: form.elements.listening_practice_enabled.checked, typing_practice_enabled: form.elements.typing_practice_enabled.checked,
          adaptive_cards_enabled: form.elements.adaptive_cards_enabled.checked
        }}),
        send("reminder.preferences.save", { patch: {
          enabled: form.elements.reminder_enabled.checked, timezone: data.get("timezone"),
          quiet_hours_start: String(data.get("quiet_hours_start") || ""), quiet_hours_end: String(data.get("quiet_hours_end") || ""),
          max_notifications_per_day: Number(data.get("max_notifications_per_day")), min_interval_minutes: Number(data.get("min_interval_minutes"))
        }}),
        send("settings.save", { settings: {
          apiBaseUrl: local.apiBaseUrl, sourceLanguage: local.sourceLanguage, translationLanguage: local.translationLanguage,
          savePageUrl: form.elements.save_page_url.checked, savePageTitle: form.elements.save_page_title.checked, saveContext: form.elements.save_context.checked,
          smartCaptureEnabled: form.elements.smart_capture_enabled.checked, themeMode: data.get("theme_mode"), uiLocale: data.get("ui_locale")
        }})
      ]);
      saved = true;
      saveState.textContent = "All changes saved";
      saveState.className = "settings-save-state saved";
      showToast("Settings saved", "success");
    } catch (error) {
      saveState.textContent = "Could not save changes";
      saveState.className = "settings-save-state error";
      showToast(error.message || String(error), "error");
    } finally {
      saveButton.textContent = "Save changes";
      saveButton.disabled = saved;
    }
  });
}

export function progressViewHTML(progress = {}) {
  const rate = Math.round(Number(progress.remembered_rate_30d || 0) * 100);
  const workload = Array.isArray(progress.workload) ? progress.workload : [];
  const max = Math.max(1, ...workload.map((day) => Number(day.count || 0)));
  const dueNow = Number(progress.due_now || 0);
  const nextSevenDays = workload.reduce((sum, day) => sum + Number(day.count || 0), 0);
  const workloadLabel = workload.length ? `Upcoming reviews for the next seven days. ${workload.map((day) => `${shortDay(day.date)}: ${Number(day.count || 0)} reviews`).join("; ")}.` : "No reviews are scheduled in the next seven days.";
  return `
    <header class="page-head"><div><span class="eyebrow">Progress</span><h1>See what needs attention next.</h1><p class="muted">Review activity comes from scored FSRS history · timezone ${escapeText(progress.timezone || "UTC")}</p></div><a class="primary" href="#/review">Study now</a></header>
    <div class="progress-stats priority-stats">
      ${progressStat(progress.reviews_today, "Reviews today", "Completed scored reviews")}${progressStat(dueNow, "Due now", dueNow ? "Ready to review" : "Nothing waiting")}${progressStat(progress.streak_days, "Day streak", "Consecutive active days")}${progressStat(`${rate}%`, "Remembered · 30d", "Rated Good or Easy")}
    </div>
    <section class="card section-card progress-section"><div class="section-title-row"><div><span class="eyebrow">Scheduled reviews · next 7 days</span><h2>Upcoming reviews</h2></div><span class="workload-summary">${nextSevenDays ? `${nextSevenDays} scheduled` : "None in next 7 days"}</span></div>${workload.length ? `<div class="workload-chart" role="img" aria-label="${escapeText(workloadLabel)}">${workload.map((day) => `<div class="workload-day"><div class="workload-bar-wrap"><span class="workload-bar" style="height:${Math.round((Number(day.count || 0) / max) * 100)}%"></span></div><strong>${Number(day.count || 0)}</strong><small>${escapeText(shortDay(day.date))}</small></div>`).join("")}</div>` : '<div class="progress-empty"><strong>No reviews scheduled in the next 7 days</strong><span>Reviews scheduled farther out will appear here when they enter this 7-day window.</span></div>'}</section>
    <section class="card section-card progress-section"><div class="section-title-row"><div><span class="eyebrow">Vocabulary health</span><h2>Where your words are</h2></div></div><div class="health-stats">${healthStat(progress.active_words, "Active", "Currently in learning")}${healthStat(progress.mature_words, "Mature", "21d+ scheduled interval")}${healthStat(progress.difficult_words, "Difficult", "3+ lapses")}${healthStat(progress.new_7d, "New · 7d", "Recently introduced")}${healthStat(formatMillis(progress.average_duration_ms_7d), "Avg. answer", "Last 7 days")}</div></section>
    <details class="card section-card progress-section progress-explainer"><summary>How these metrics are calculated</summary><p class="muted">“Remembered” is the share of review events rated Good or Easy in the last 30 days. Mature words have a scheduled interval of at least 21 days; Difficult words have 3 or more lapses. Unscored practice does not change these review metrics.</p></details>`;
}

export function settingsViewHTML(learning = {}, reminder = {}, local = {}) {
  return `
    <header class="page-head"><div><span class="eyebrow">Settings</span><h1>Make Vade fit your learning rhythm.</h1><p class="muted">The everyday choices stay visible. Scheduling and privacy details are available when you need them.</p></div></header>
    <form id="full-settings" class="settings-grid">
      <section class="card section-card settings-section appearance-section"><span class="eyebrow">Appearance</span><h2>Theme & language</h2><p class="muted">Follow your device or keep Vade consistently light or dark.</p><fieldset class="theme-choice-group"><legend class="sr-only">Choose theme</legend>${themeChoice("system","System","Follows your device",local.themeMode)}${themeChoice("light","Light","Bright, calm surfaces",local.themeMode)}${themeChoice("dark","Dark","Low-light friendly",local.themeMode)}</fieldset><div class="settings-fields"><label>App language<select name="ui_locale" class="select-control"><option value="system" ${String(local.uiLocale || "system") === "system" ? "selected" : ""}>System</option><option value="en" ${local.uiLocale === "en" ? "selected" : ""}>English</option><option value="vi" ${local.uiLocale === "vi" ? "selected" : ""}>Tiếng Việt</option></select><small>Changes the Vade interface only. Learning and meaning languages stay unchanged.</small></label></div></section>
      <section class="card section-card settings-section"><span class="eyebrow">Study</span><h2>Daily study</h2><p class="muted">Set a sustainable workload and how pronunciation behaves.</p><div class="settings-fields"><label>New words per day<input name="new_cards_per_day" type="number" min="0" max="100" value="${Number(learning.new_cards_per_day || 0)}"></label><label>Review goal per day<input name="review_goal_per_day" type="number" min="1" max="500" value="${Number(learning.review_goal_per_day || 30)}"></label><label>Learning language<select name="preferred_source_language" class="select-control"><option value="en">English</option></select></label><label>Meaning language<select name="preferred_target_language" class="select-control"><option value="vi">Vietnamese</option></select></label><label>Pronunciation<select name="preferred_pronunciation_locale" class="select-control"><option value="en-US">English · US</option><option value="en-GB">English · UK</option></select></label></div><label class="toggle-row"><input name="auto_play_pronunciation" type="checkbox" ${learning.auto_play_pronunciation ? "checked" : ""}><span><strong>Auto-play pronunciation</strong><small>Play the word when a study card opens.</small></span></label></section>
      <details class="card section-card settings-section settings-disclosure"><summary><span><span class="eyebrow">Optional learning</span><strong>Practice & adaptive cards</strong></span><span class="muted">Choose extra exercises</span></summary><div class="advanced-settings-body"><p class="muted">Scored adaptive cards can create additional review cards. The practice modes below are unscored and never move your next review.</p>${practiceToggle("adaptive_cards_enabled","Unlock harder scored cards","Add productive recall and cloze cards when mastery is strong enough",learning.adaptive_cards_enabled !== false)}<div class="settings-subsection"><strong>Unscored practice</strong>${practiceToggle("productive_recall_enabled","Productive recall","Vietnamese meaning → English term",learning.productive_recall_enabled)}${practiceToggle("cloze_practice_enabled","Cloze context","Recall the missing term inside your source sentence",learning.cloze_practice_enabled)}${practiceToggle("listening_practice_enabled","Listening","Hear pronunciation before revealing the spelling",learning.listening_practice_enabled)}${practiceToggle("typing_practice_enabled","Typing","Type the exact English term and check locally",learning.typing_practice_enabled)}</div></div></details>
      <section class="card section-card settings-section"><span class="eyebrow">Reminders</span><h2>Review notifications</h2>${practiceToggle("reminder_enabled","Due review notifications","Only learned cards that are due can notify you",reminder.enabled)}<details class="settings-details" ${reminder.enabled ? "open" : ""}><summary>Notification timing</summary><div class="settings-fields"><label>Timezone<input name="timezone" type="text" value="${escapeText(reminder.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC")}"></label><label>Quiet hours start<input name="quiet_hours_start" type="time" value="${escapeText(reminder.quiet_hours_start || "")}"></label><label>Quiet hours end<input name="quiet_hours_end" type="time" value="${escapeText(reminder.quiet_hours_end || "")}"></label><label>Max notifications/day<input name="max_notifications_per_day" type="number" min="1" max="100" value="${Number(reminder.max_notifications_per_day || 12)}"></label><label>Minimum interval (min)<input name="min_interval_minutes" type="number" min="1" max="1440" value="${Number(reminder.min_interval_minutes || 30)}"></label></div></details></section>
      <section class="card section-card settings-section"><span class="eyebrow">Capture</span><h2>Capture from the web</h2><p class="muted">Keep capture fast while deciding how much source context Vade stores.</p>${practiceToggle("smart_capture_enabled","Selection bubble","Show Vade after highlighting text; HTTPS access is requested only when enabled",local.smartCaptureEnabled === true)}<details class="settings-details"><summary>Capture privacy</summary>${practiceToggle("save_page_url","Save page URL","Keep the source link with web captures",local.savePageUrl !== false)}${practiceToggle("save_page_title","Save page title","Keep the source page title",local.savePageTitle !== false)}${practiceToggle("save_context","Save surrounding context","Read/store nearby text and selection offsets",local.saveContext !== false)}</details></section>
      <details class="card section-card settings-section settings-disclosure"><summary><span><span class="eyebrow">Advanced</span><strong>FSRS scheduling</strong></span><span class="muted">Desired retention · ${Number(learning.desired_retention || 0.9).toFixed(2)}</span></summary><div class="advanced-settings-body"><label>Desired retention<input name="desired_retention" type="number" min="0.60" max="0.99" step="0.01" value="${Number(learning.desired_retention || 0.9).toFixed(2)}"><small>Higher retention usually means shorter intervals and more reviews. Change this only if you understand the workload trade-off.</small></label></div></details>
      <div class="settings-save"><span id="settings-save-state" class="settings-save-state saved" role="status" aria-live="polite">All changes saved</span><button class="primary" type="submit" disabled>Save changes</button></div>
    </form>`;
}

async function ensureSmartCapturePermission(enabled) {
  if (!enabled) return;
  const granted = await chrome.permissions.request({ origins: ["https://*/*"] });
  if (!granted) throw new Error("HTTPS page access is required for the selection bubble");
}

function progressStat(value, label, copy = "") {
  return `<section class="card progress-stat"><strong>${escapeText(value)}</strong><span>${escapeText(label)}</span>${copy ? `<small>${escapeText(copy)}</small>` : ""}</section>`;
}

function healthStat(value, label, copy) {
  return `<div class="health-stat"><strong>${escapeText(value)}</strong><span>${escapeText(label)}</span><small>${escapeText(copy)}</small></div>`;
}

function themeChoice(value, label, copy, current) {
  const checked = String(current || "system").toLowerCase() === value;
  const icon = value === "light" ? "sun" : value === "dark" ? "moon" : "monitor";
  return `<label class="theme-choice"><input name="theme_mode" type="radio" value="${value}" ${checked ? "checked" : ""}><svg class="ui-icon" aria-hidden="true"><use href="icons.svg#${icon}"></use></svg><span><strong>${label}</strong><small>${copy}</small></span></label>`;
}

function practiceToggle(name, title, copy, checked) {
  return `<label class="toggle-row"><input name="${name}" type="checkbox" ${checked ? "checked" : ""}><span><strong>${escapeText(title)}</strong><small>${escapeText(copy)}</small></span></label>`;
}

function formatMillis(value) {
  const ms = Number(value || 0);
  if (!ms) return "—";
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;
}

function shortDay(value) {
  const date = new Date(`${value}T00:00:00`);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(date) : value;
}

function escapeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
