import { getI18n } from "./i18n.js";

const t = (key, params = {}) => getI18n().t(key, params);
const tp = (key, count, params = {}) => getI18n().plural(key, count, params);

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
    saveState.textContent = t("settings.unsaved");
    saveState.className = "settings-save-state dirty";
  };
  form.addEventListener("input", markDirty);
  form.addEventListener("change", markDirty);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    saveButton.disabled = true;
    saveButton.textContent = t("common.saving");
    saveState.textContent = t("settings.savingChanges");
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
      saveState.textContent = t("settings.allSaved");
      saveState.className = "settings-save-state saved";
      showToast(t("settings.saved"), "success");
    } catch (error) {
      saveState.textContent = t("settings.couldNotSave");
      saveState.className = "settings-save-state error";
      showToast(error.message || String(error), "error");
    } finally {
      saveButton.textContent = t("settings.saveChanges");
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
  const workloadDays = workload.map((day) => t("progress.upcoming.dayA11y", { day: shortDay(day.date), count: Number(day.count || 0) })).join("; ");
  const workloadLabel = workload.length ? t("progress.upcoming.a11y", { days: workloadDays }) : t("progress.upcoming.noneA11y");
  return `
    <header class="page-head"><div><span class="eyebrow">${t("progress.eyebrow")}</span><h1>${t("progress.title")}</h1><p class="muted">${t("progress.description", { timezone: escapeText(progress.timezone || "UTC") })}</p></div><a class="primary" href="#/review">${t("study.now")}</a></header>
    <div class="progress-stats priority-stats">
      ${progressStat(progress.reviews_today, t("progress.reviewsToday"), t("progress.reviewsTodayCopy"))}${progressStat(dueNow, t("progress.dueNow"), dueNow ? t("progress.readyReview") : t("progress.nothingWaiting"))}${progressStat(progress.streak_days, t("progress.dayStreak"), t("progress.dayStreakCopy"))}${progressStat(`${rate}%`, t("progress.remembered"), t("progress.rememberedCopy"))}
    </div>
    <section class="card section-card progress-section"><div class="section-title-row"><div><span class="eyebrow">${t("progress.upcoming.eyebrow")}</span><h2>${t("progress.upcoming.title")}</h2></div><span class="workload-summary">${nextSevenDays ? tp("progress.upcoming.scheduled", nextSevenDays) : t("progress.upcoming.none")}</span></div>${workload.length ? `<div class="workload-chart" role="img" aria-label="${escapeText(workloadLabel)}">${workload.map((day) => `<div class="workload-day"><div class="workload-bar-wrap"><span class="workload-bar" style="height:${Math.round((Number(day.count || 0) / max) * 100)}%"></span></div><strong>${Number(day.count || 0)}</strong><small>${escapeText(shortDay(day.date))}</small></div>`).join("")}</div>` : `<div class="progress-empty"><strong>${t("progress.upcoming.emptyTitle")}</strong><span>${t("progress.upcoming.emptyCopy")}</span></div>`}</section>
    <section class="card section-card progress-section"><div class="section-title-row"><div><span class="eyebrow">${t("progress.healthEyebrow")}</span><h2>${t("progress.healthTitle")}</h2></div></div><div class="health-stats">${healthStat(progress.active_words, t("progress.active"), t("progress.activeCopy"))}${healthStat(progress.mature_words, t("progress.mature"), t("progress.matureCopy"))}${healthStat(progress.difficult_words, t("progress.difficult"), t("progress.difficultCopy"))}${healthStat(progress.new_7d, t("progress.new7d"), t("progress.new7dCopy"))}${healthStat(formatMillis(progress.average_duration_ms_7d), t("progress.avgAnswer"), t("progress.last7d"))}</div></section>
    <details class="card section-card progress-section progress-explainer"><summary>${t("progress.explainerTitle")}</summary><p class="muted">${t("progress.explainerCopy")}</p></details>`;
}

export function settingsViewHTML(learning = {}, reminder = {}, local = {}) {
  const retention = Number(learning.desired_retention || 0.9).toFixed(2);
  return `
    <header class="page-head"><div><span class="eyebrow">${t("settings.eyebrow")}</span><h1>${t("settings.title")}</h1><p class="muted">${t("settings.description")}</p></div></header>
    <form id="full-settings" class="settings-grid">
      <section class="card section-card settings-section appearance-section"><span class="eyebrow">${t("settings.appearance")}</span><h2>${t("settings.themeLanguage")}</h2><p class="muted">${t("settings.themeCopy")}</p><fieldset class="theme-choice-group"><legend class="sr-only">${t("settings.chooseTheme")}</legend>${themeChoice("system",t("settings.themeSystem"),t("settings.themeSystemCopy"),local.themeMode)}${themeChoice("light",t("settings.themeLight"),t("settings.themeLightCopy"),local.themeMode)}${themeChoice("dark",t("settings.themeDark"),t("settings.themeDarkCopy"),local.themeMode)}</fieldset><div class="settings-fields"><label>${t("settings.appLanguage")}<select name="ui_locale" class="select-control"><option value="system" ${String(local.uiLocale || "system") === "system" ? "selected" : ""}>${t("settings.languageSystem")}</option><option value="en" ${local.uiLocale === "en" ? "selected" : ""}>${t("settings.languageEnglish")}</option><option value="vi" ${local.uiLocale === "vi" ? "selected" : ""}>${t("settings.languageVietnamese")}</option></select><small>${t("settings.appLanguageCopy")}</small></label></div></section>
      <section class="card section-card settings-section"><span class="eyebrow">${t("settings.study")}</span><h2>${t("settings.dailyStudy")}</h2><p class="muted">${t("settings.dailyStudyCopy")}</p><div class="settings-fields"><label>${t("settings.newWordsPerDay")}<input name="new_cards_per_day" type="number" min="0" max="100" value="${Number(learning.new_cards_per_day || 0)}"></label><label>${t("settings.reviewGoal")}<input name="review_goal_per_day" type="number" min="1" max="500" value="${Number(learning.review_goal_per_day || 30)}"></label><label>${t("settings.learningLanguage")}<select name="preferred_source_language" class="select-control"><option value="en">English</option></select></label><label>${t("settings.meaningLanguage")}<select name="preferred_target_language" class="select-control"><option value="vi">Vietnamese</option></select></label><label>${t("settings.pronunciation")}<select name="preferred_pronunciation_locale" class="select-control"><option value="en-US">English · US</option><option value="en-GB">English · UK</option></select></label></div><label class="toggle-row"><input name="auto_play_pronunciation" type="checkbox" ${learning.auto_play_pronunciation ? "checked" : ""}><span><strong>${t("settings.autoPronunciation")}</strong><small>${t("settings.autoPronunciationCopy")}</small></span></label></section>
      <details class="card section-card settings-section settings-disclosure"><summary><span><span class="eyebrow">${t("settings.optionalLearning")}</span><strong>${t("settings.practiceAdaptive")}</strong></span><span class="muted">${t("settings.chooseExercises")}</span></summary><div class="advanced-settings-body"><p class="muted">${t("settings.practiceAdaptiveCopy")}</p>${practiceToggle("adaptive_cards_enabled",t("settings.unlockHarder"),t("settings.unlockHarderCopy"),learning.adaptive_cards_enabled !== false)}<div class="settings-subsection"><strong>${t("settings.unscoredPractice")}</strong>${practiceToggle("productive_recall_enabled",t("settings.productiveRecall"),t("settings.productiveRecallCopy"),learning.productive_recall_enabled)}${practiceToggle("cloze_practice_enabled",t("settings.clozeContext"),t("settings.clozeContextCopy"),learning.cloze_practice_enabled)}${practiceToggle("listening_practice_enabled",t("settings.listening"),t("settings.listeningCopy"),learning.listening_practice_enabled)}${practiceToggle("typing_practice_enabled",t("settings.typing"),t("settings.typingCopy"),learning.typing_practice_enabled)}</div></div></details>
      <section class="card section-card settings-section"><span class="eyebrow">${t("settings.reminders")}</span><h2>${t("settings.reviewNotifications")}</h2>${practiceToggle("reminder_enabled",t("settings.dueNotifications"),t("settings.dueNotificationsCopy"),reminder.enabled)}<details class="settings-details" ${reminder.enabled ? "open" : ""}><summary>${t("settings.notificationTiming")}</summary><div class="settings-fields"><label>${t("settings.timezone")}<input name="timezone" type="text" value="${escapeText(reminder.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC")}"></label><label>${t("settings.quietStart")}<input name="quiet_hours_start" type="time" value="${escapeText(reminder.quiet_hours_start || "")}"></label><label>${t("settings.quietEnd")}<input name="quiet_hours_end" type="time" value="${escapeText(reminder.quiet_hours_end || "")}"></label><label>${t("settings.maxNotifications")}<input name="max_notifications_per_day" type="number" min="1" max="100" value="${Number(reminder.max_notifications_per_day || 12)}"></label><label>${t("settings.minInterval")}<input name="min_interval_minutes" type="number" min="1" max="1440" value="${Number(reminder.min_interval_minutes || 30)}"></label></div></details></section>
      <section class="card section-card settings-section"><span class="eyebrow">${t("settings.capture")}</span><h2>${t("settings.captureFromWeb")}</h2><p class="muted">${t("settings.captureFromWebCopy")}</p>${practiceToggle("smart_capture_enabled",t("settings.selectionBubble"),t("settings.selectionBubbleFullCopy"),local.smartCaptureEnabled === true)}<details class="settings-details"><summary>${t("settings.capturePrivacy")}</summary>${practiceToggle("save_page_url",t("settings.savePageUrl"),t("settings.savePageUrlFullCopy"),local.savePageUrl !== false)}${practiceToggle("save_page_title",t("settings.savePageTitle"),t("settings.savePageTitleFullCopy"),local.savePageTitle !== false)}${practiceToggle("save_context",t("settings.saveContext"),t("settings.saveContextFullCopy"),local.saveContext !== false)}</details></section>
      <details class="card section-card settings-section settings-disclosure"><summary><span><span class="eyebrow">${t("settings.advanced")}</span><strong>${t("settings.fsrs")}</strong></span><span class="muted">${t("settings.desiredRetention", { value: retention })}</span></summary><div class="advanced-settings-body"><label>${t("settings.desiredRetentionLabel")}<input name="desired_retention" type="number" min="0.60" max="0.99" step="0.01" value="${retention}"><small>${t("settings.desiredRetentionCopy")}</small></label></div></details>
      <div class="settings-save"><span id="settings-save-state" class="settings-save-state saved" role="status" aria-live="polite">${t("settings.allSaved")}</span><button class="primary" type="submit" disabled>${t("settings.saveChanges")}</button></div>
    </form>`;
}

async function ensureSmartCapturePermission(enabled) {
  if (!enabled) return;
  const granted = await chrome.permissions.request({ origins: ["https://*/*"] });
  if (!granted) throw new Error(t("settings.permissionSelection"));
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
  if (ms < 1000) return t("time.millisecondsShort", { value: getI18n().formatNumber(ms) });
  return t("time.secondsShort", { value: getI18n().formatNumber(ms / 1000, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) });
}

function shortDay(value) {
  const date = new Date(`${value}T00:00:00`);
  return Number.isFinite(date.getTime()) ? getI18n().formatWeekday(date, { weekday: "short" }) : value;
}

function escapeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
