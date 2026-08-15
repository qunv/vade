import { getI18n } from "./i18n.js";

const t = (key, params = {}) => getI18n().t(key, params);
const tp = (key, count, params = {}) => getI18n().plural(key, count, params);

export async function renderProgressView({ view, send }) {
  const progress = await send("progress.overview");
  view.innerHTML = progressViewHTML(progress);
}

export async function renderSettingsView({ view, send, showToast }) {
  const [learning, reminder, local, account] = await Promise.all([
    send("learning.preferences.get"),
    send("reminder.preferences.get"),
    send("settings.get"),
    send("auth.password.status").catch(() => ({ hasPassword: null }))
  ]);
  view.innerHTML = settingsViewHTML(learning, reminder, local, account);
  bindPasswordSecurity({ send, showToast });
  bindSettingsNavigation();

  const form = document.getElementById("full-settings");
  if (!form) return;
  const saveButton = form.querySelector('button[type="submit"]');
  const saveBar = document.getElementById("settings-save-bar");
  const saveState = document.getElementById("settings-save-state");
  const discardButton = document.getElementById("settings-discard");
  form.elements.preferred_pronunciation_locale.value = learning.preferred_pronunciation_locale || "en-US";
  let baseline = settingsFormSignature(form);

  const syncDirtyState = () => {
    const dirty = settingsFormSignature(form) !== baseline;
    saveButton.disabled = !dirty;
    saveBar.hidden = !dirty;
    saveState.textContent = dirty ? t("settings.unsaved") : t("settings.allSaved");
    saveState.className = `settings-save-state ${dirty ? "dirty" : "saved"}`;
  };

  form.addEventListener("input", syncDirtyState);
  form.addEventListener("change", syncDirtyState);
  discardButton?.addEventListener("click", () => {
    form.reset();
    syncDirtyState();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    saveBar.hidden = false;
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
      baseline = settingsFormSignature(form);
      saveState.textContent = t("settings.allSaved");
      saveState.className = "settings-save-state saved";
      saveBar.hidden = true;
      showToast(t("settings.saved"), "success");
    } catch (error) {
      saveState.textContent = t("settings.couldNotSave");
      saveState.className = "settings-save-state error";
      saveBar.hidden = false;
      showToast(error.message || String(error), "error");
    } finally {
      saveButton.textContent = t("settings.saveChanges");
      saveButton.disabled = saved;
    }
  });
}

export function progressViewHTML(progress = {}) {
  const rateValue = Number(progress.remembered_rate_30d || 0);
  const rate = Math.round(rateValue * 100);
  const rememberedReviews30 = Number(progress.remembered_reviews_30d || 0);
  const totalReviews30 = Number(progress.total_reviews_30d || 0);
  const retentionValue = totalReviews30 > 0 || rateValue > 0 ? `${rate}%` : "—";
  const retentionCopy = totalReviews30 > 0
    ? t("progress.retentionSample", { remembered: rememberedReviews30, total: totalReviews30 })
    : t("progress.retentionNoSample");
  const workload = Array.isArray(progress.workload) ? progress.workload : [];
  const dueNow = Number(progress.due_now || 0);
  const newWaiting = Math.max(0, Number(progress.new_waiting || 0));
  const newDailyLimit = Math.max(0, Number(progress.new_daily_limit || 0));
  const todayPlan = progressTodayPlan(progress, workload);
  const scheduledReviews7d = workload.reduce((sum, day) => sum + Math.max(0, Number(day.count || 0)), 0);
  const plannedNew7d = workload.reduce((sum, day) => sum + Math.max(0, Number(day.planned_new || 0)), 0);
  const beyondPlan = Math.max(0, newWaiting - plannedNew7d);
  const max = Math.max(1, ...workload.map((day, index) => index === 0 && todayPlan.total > 0
    ? todayPlan.total
    : Math.max(0, Number(day.count || 0)) + Math.max(0, Number(day.planned_new || 0))));
  const plannedNewToday = Math.max(0, Number(workload[0]?.planned_new || 0));
  const nextScheduledIndex = workload.findIndex((day) => Math.max(0, Number(day.count || 0)) + Math.max(0, Number(day.planned_new || 0)) > 0);
  const nextScheduled = nextScheduledIndex >= 0 ? workload[nextScheduledIndex] : null;
  const nextScheduledDay = nextScheduled
    ? (nextScheduledIndex === 0 ? t("progress.upcoming.today") : shortDay(nextScheduled.date))
    : "";
  const nextReviews = Math.max(0, Number(nextScheduled?.count || 0));
  const nextNew = Math.max(0, Number(nextScheduled?.planned_new || 0));
  const nextWorkCopy = nextScheduled
    ? (nextReviews > 0 && nextNew > 0
      ? tp("progress.upcoming.nextMixed", nextReviews, { new: nextNew, day: nextScheduledDay })
      : nextReviews > 0
        ? tp("progress.upcoming.next", nextReviews, { day: nextScheduledDay })
        : tp("progress.upcoming.nextNew", nextNew, { day: nextScheduledDay }))
    : t("progress.upcoming.none");
  const focusCopy = dueNow > 0
    ? t("progress.focusDueCopy")
    : plannedNewToday > 0
      ? tp("progress.focusNewCopy", plannedNewToday)
      : nextScheduled
        ? nextWorkCopy
        : t("progress.focusNoUpcoming");
  const workloadDays = workload.map((day, index) => t("progress.upcoming.dayA11y", {
    day: index === 0 ? t("progress.upcoming.today") : shortDay(day.date),
    reviews: Math.max(0, Number(day.count || 0)),
    new: Math.max(0, Number(day.planned_new || 0))
  })).join("; ");
  const workloadLabel = workload.length ? t("progress.upcoming.a11y", { days: workloadDays }) : t("progress.upcoming.noneA11y");
  const scheduledWeekCopy = scheduledReviews7d ? tp("progress.upcoming.weekTotal", scheduledReviews7d) : "";
  const plannedWeekCopy = plannedNew7d ? tp("progress.upcoming.plannedNewWeek", plannedNew7d) : "";
  const workloadSectionCopy = [scheduledWeekCopy, plannedWeekCopy].filter(Boolean).join(" · ") || t("progress.upcoming.emptyCopy");
  const beyondPlanCopy = beyondPlan
    ? (newDailyLimit > 0
      ? tp("progress.upcoming.beyondPlan", beyondPlan)
      : tp("progress.upcoming.noNewCapacity", beyondPlan))
    : "";

  return `
    <header class="page-head progress-page-head"><div><span class="eyebrow">${t("progress.eyebrow")}</span><h1>${t("progress.title")}</h1><p class="muted">${t("progress.description")}</p></div></header>
    <section class="card progress-focus ${dueNow > 0 ? "is-due" : "is-clear"}">
      <div class="progress-focus-icon" aria-hidden="true"><svg class="ui-icon"><use href="icons.svg#${dueNow > 0 ? "review" : "check"}"></use></svg></div>
      <div class="progress-focus-copy"><span class="eyebrow">${t("progress.focusEyebrow")}</span><h2>${dueNow > 0 ? tp("progress.focusDueTitle", dueNow) : plannedNewToday > 0 ? tp("progress.focusNewTitle", plannedNewToday) : t("progress.focusClearTitle")}</h2><p>${escapeText(focusCopy)}</p></div>
      <a class="primary progress-focus-action" href="${dueNow > 0 ? "#/review" : "#/home"}">${dueNow > 0 ? t("progress.reviewNow") : t("progress.todayPlan")}</a>
    </section>
    <div class="progress-stats" role="list" aria-label="${escapeText(t("progress.summaryA11y"))}">
      ${progressStat(retentionValue, t("progress.remembered"), retentionCopy)}${progressStat(progress.streak_days, t("progress.dayStreak"), t("progress.dayStreakCopy"))}${progressStat(progress.reviews_today, t("progress.reviewsToday"), t("progress.reviewsTodayCopy"))}
    </div>
    <section class="card section-card progress-section progress-workload-section"><div class="section-title-row"><div><span class="eyebrow">${t("progress.upcoming.eyebrow")}</span><h2>${t("progress.upcoming.title")}</h2><p class="muted section-copy">${escapeText(workloadSectionCopy)}</p></div><span class="workload-summary">${escapeText(nextWorkCopy)}</span></div>${workload.length ? `<div class="workload-chart" role="list" aria-label="${escapeText(workloadLabel)}">${workload.map((day, index) => workloadDayHTML(day, index, max, todayPlan)).join("")}</div>` : `<div class="progress-empty"><strong>${t("progress.upcoming.emptyTitle")}</strong><span>${t("progress.upcoming.emptyCopy")}</span></div>`}${beyondPlanCopy ? `<div class="workload-new-note"><svg class="ui-icon" aria-hidden="true"><use href="icons.svg#info"></use></svg><span>${escapeText(beyondPlanCopy)}</span></div>` : ""}</section>
    <section class="card section-card progress-section progress-health-section"><div class="section-title-row"><div><span class="eyebrow">${t("progress.healthEyebrow")}</span><h2>${t("progress.healthTitle")}</h2><p class="muted section-copy">${t("progress.healthCopy")}</p></div></div><div class="health-stats" role="list">${healthStat(progress.active_words, t("progress.active"), t("progress.activeCopy"))}${healthStat(progress.mature_words, t("progress.mature"), t("progress.matureCopy"))}${healthStat(progress.difficult_words, t("progress.difficult"), t("progress.difficultCopy"))}${healthStat(progress.new_7d, t("progress.new7d"), t("progress.new7dCopy"))}</div></section>
    <details class="card section-card progress-section progress-explainer"><summary><span>${t("progress.explainerTitle")}</span><svg class="ui-icon" aria-hidden="true"><use href="icons.svg#chevron-down"></use></svg></summary><div class="progress-explainer-body"><p class="muted">${t("progress.explainerCopy")}</p><p class="muted progress-timezone">${t("progress.timezoneDetail", { timezone: escapeText(progress.timezone || "UTC") })}</p></div></details>`;
}

export function settingsViewHTML(learning = {}, reminder = {}, local = {}, account = {}) {
  const retention = Number(learning.desired_retention || 0.9).toFixed(2);
  const pronunciation = learning.preferred_pronunciation_locale || "en-US";
  const timezone = reminder.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  return `
    <header class="page-head settings-page-head"><div><span class="eyebrow">${t("settings.eyebrow")}</span><h1>${t("settings.title")}</h1><p class="muted">${t("settings.description")}</p></div></header>
    <div class="settings-layout">
      <nav class="settings-subnav" aria-label="${escapeText(t("settings.onThisPage"))}">
        <span class="settings-subnav-title">${t("settings.onThisPage")}</span>
        <button type="button" class="settings-nav-link" data-settings-target="settings-account">${t("settings.account")}</button>
        <button type="button" class="settings-nav-link" data-settings-target="settings-appearance">${t("settings.appearance")}</button>
        <button type="button" class="settings-nav-link" data-settings-target="settings-learning">${t("settings.study")}</button>
        <button type="button" class="settings-nav-link" data-settings-target="settings-notifications">${t("settings.notificationsCapture")}</button>
        <button type="button" class="settings-nav-link" data-settings-target="settings-advanced">${t("settings.advanced")}</button>
      </nav>
      <div class="settings-content">
        ${accountSecurityHTML(account)}
        <form id="full-settings" class="settings-form">
          <section id="settings-appearance" class="card section-card settings-section settings-major-section" tabindex="-1">
            <div class="settings-section-head"><div><span class="eyebrow">${t("settings.appearance")}</span><h2>${t("settings.themeLanguage")}</h2><p class="muted">${t("settings.themeCopy")}</p></div></div>
            <div class="settings-block"><h3>${t("settings.chooseTheme")}</h3><fieldset class="theme-choice-group"><legend class="sr-only">${t("settings.chooseTheme")}</legend>${themeChoice("system",t("settings.themeSystem"),t("settings.themeSystemCopy"),local.themeMode)}${themeChoice("light",t("settings.themeLight"),t("settings.themeLightCopy"),local.themeMode)}${themeChoice("dark",t("settings.themeDark"),t("settings.themeDarkCopy"),local.themeMode)}</fieldset></div>
            <div class="settings-row settings-row-language"><div><h3>${t("settings.appLanguage")}</h3><p>${t("settings.appLanguageCopy")}</p></div><label class="settings-control-label"><span class="sr-only">${t("settings.appLanguage")}</span><select name="ui_locale" class="select-control"><option value="system" ${String(local.uiLocale || "system") === "system" ? "selected" : ""}>${t("settings.languageSystem")}</option><option value="en" ${local.uiLocale === "en" ? "selected" : ""}>${t("settings.languageEnglish")}</option><option value="vi" ${local.uiLocale === "vi" ? "selected" : ""}>${t("settings.languageVietnamese")}</option></select></label></div>
          </section>

          <section id="settings-learning" class="card section-card settings-section settings-major-section" tabindex="-1">
            <div class="settings-section-head"><div><span class="eyebrow">${t("settings.study")}</span><h2>${t("settings.dailyStudy")}</h2><p class="muted">${t("settings.dailyStudyCopy")}</p></div></div>
            <div class="settings-preference-grid">
              <section class="settings-preference-group"><h3>${t("settings.studyLoad")}</h3><p>${t("settings.studyLoadCopy")}</p><div class="settings-fields"><label>${t("settings.newWordsPerDay")}<input name="new_cards_per_day" type="number" min="0" max="100" value="${Number(learning.new_cards_per_day || 0)}"></label><label>${t("settings.reviewGoal")}<input name="review_goal_per_day" type="number" min="1" max="500" value="${Number(learning.review_goal_per_day || 30)}"></label></div></section>
              <section class="settings-preference-group"><h3>${t("settings.languagePair")}</h3><p>${t("settings.languagePairCopy")}</p><div class="settings-language-pair" aria-label="${escapeText(t("settings.languagePairValue"))}"><strong>English</strong><span aria-hidden="true">→</span><strong>Vietnamese</strong></div><input name="preferred_source_language" type="hidden" value="${escapeText(learning.preferred_source_language || "en")}"><input name="preferred_target_language" type="hidden" value="${escapeText(learning.preferred_target_language || "vi")}"></section>
              <section class="settings-preference-group"><h3>${t("settings.pronunciation")}</h3><p>${t("settings.pronunciationCopy")}</p><label class="settings-control-label">${t("settings.voiceVariant")}<select name="preferred_pronunciation_locale" class="select-control"><option value="en-US" ${pronunciation === "en-US" ? "selected" : ""}>English · US</option><option value="en-GB" ${pronunciation === "en-GB" ? "selected" : ""}>English · UK</option></select></label><label class="toggle-row"><input name="auto_play_pronunciation" type="checkbox" ${learning.auto_play_pronunciation ? "checked" : ""}><span><strong>${t("settings.autoPronunciation")}</strong><small>${t("settings.autoPronunciationCopy")}</small></span></label></section>
            </div>
            <details class="settings-inline-disclosure"><summary><span><strong>${t("settings.practiceAdaptive")}</strong><small>${t("settings.chooseExercises")}</small></span><svg class="ui-icon" aria-hidden="true"><use href="icons.svg#chevron-down"></use></svg></summary><div class="settings-inline-disclosure-body"><p class="muted">${t("settings.practiceAdaptiveCopy")}</p>${practiceToggle("adaptive_cards_enabled",t("settings.unlockHarder"),t("settings.unlockHarderCopy"),learning.adaptive_cards_enabled !== false)}<div class="settings-subsection"><strong>${t("settings.unscoredPractice")}</strong>${practiceToggle("productive_recall_enabled",t("settings.productiveRecall"),t("settings.productiveRecallCopy"),learning.productive_recall_enabled)}${practiceToggle("cloze_practice_enabled",t("settings.clozeContext"),t("settings.clozeContextCopy"),learning.cloze_practice_enabled)}${practiceToggle("listening_practice_enabled",t("settings.listening"),t("settings.listeningCopy"),learning.listening_practice_enabled)}${practiceToggle("typing_practice_enabled",t("settings.typing"),t("settings.typingCopy"),learning.typing_practice_enabled)}</div></div></details>
          </section>

          <section id="settings-notifications" class="card section-card settings-section settings-major-section" tabindex="-1">
            <div class="settings-section-head"><div><span class="eyebrow">${t("settings.notificationsCapture")}</span><h2>${t("settings.notificationsBrowser")}</h2><p class="muted">${t("settings.notificationsBrowserCopy")}</p></div></div>
            <div class="settings-dual-grid">
              <section class="settings-pane"><span class="settings-pane-kicker">${t("settings.reminders")}</span><h3>${t("settings.reviewNotifications")}</h3>${practiceToggle("reminder_enabled",t("settings.dueNotifications"),t("settings.dueNotificationsCopy"),reminder.enabled)}<div class="settings-quiet-hours"><span>${t("settings.quietHours")}</span><div class="settings-fields"><label>${t("settings.quietStart")}<input name="quiet_hours_start" type="time" value="${escapeText(reminder.quiet_hours_start || "")}"></label><label>${t("settings.quietEnd")}<input name="quiet_hours_end" type="time" value="${escapeText(reminder.quiet_hours_end || "")}"></label></div></div><details class="settings-details"><summary><span>${t("settings.moreNotificationSettings")}</span><svg class="ui-icon" aria-hidden="true"><use href="icons.svg#chevron-down"></use></svg></summary><div class="settings-fields settings-details-fields"><label>${t("settings.timezone")}<input name="timezone" type="text" value="${escapeText(timezone)}"></label><label>${t("settings.maxNotifications")}<input name="max_notifications_per_day" type="number" min="1" max="100" value="${Number(reminder.max_notifications_per_day || 12)}"></label><label>${t("settings.minInterval")}<input name="min_interval_minutes" type="number" min="1" max="1440" value="${Number(reminder.min_interval_minutes || 30)}"></label></div></details></section>
              <section class="settings-pane settings-pane-capture"><span class="settings-pane-kicker">${t("settings.capture")}</span><h3>${t("settings.captureFromWeb")}</h3><p class="settings-pane-copy">${t("settings.captureFromWebCopy")}</p>${practiceToggle("smart_capture_enabled",t("settings.selectionBubble"),t("settings.selectionBubbleFullCopy"),local.smartCaptureEnabled === true)}<details class="settings-details"><summary><span>${t("settings.capturePrivacy")}</span><svg class="ui-icon" aria-hidden="true"><use href="icons.svg#chevron-down"></use></svg></summary><div class="settings-privacy-list">${practiceToggle("save_page_url",t("settings.savePageUrl"),t("settings.savePageUrlFullCopy"),local.savePageUrl !== false)}${practiceToggle("save_page_title",t("settings.savePageTitle"),t("settings.savePageTitleFullCopy"),local.savePageTitle !== false)}${practiceToggle("save_context",t("settings.saveContext"),t("settings.saveContextFullCopy"),local.saveContext !== false)}</div></details></section>
            </div>
          </section>

          <details id="settings-advanced" class="card section-card settings-section settings-disclosure" tabindex="-1"><summary><span><span class="eyebrow">${t("settings.advanced")}</span><strong>${t("settings.fsrs")}</strong></span><span class="settings-disclosure-meta">${t("settings.desiredRetention", { value: retention })}</span><svg class="ui-icon settings-disclosure-chevron" aria-hidden="true"><use href="icons.svg#chevron-down"></use></svg></summary><div class="advanced-settings-body"><label>${t("settings.desiredRetentionLabel")}<input name="desired_retention" type="number" min="0.60" max="0.99" step="0.01" value="${retention}"><small>${t("settings.desiredRetentionCopy")}</small></label></div></details>
          <div id="settings-save-bar" class="settings-save" hidden><span id="settings-save-state" class="settings-save-state saved" role="status" aria-live="polite">${t("settings.allSaved")}</span><button id="settings-discard" class="secondary" type="button">${t("settings.cancelChanges")}</button><button class="primary" type="submit" disabled>${t("settings.saveChanges")}</button></div>
        </form>
      </div>
    </div>`;
}

function accountSecurityHTML(account = {}) {
  const hasPassword = account.hasPassword === true;
  const canSetPassword = account.hasPassword === false;
  const statusClass = hasPassword ? "enabled" : canSetPassword ? "sso-only" : "unavailable";
  const statusText = hasPassword ? t("settings.passwordEnabled") : canSetPassword ? t("settings.ssoOnly") : t("settings.passwordStatusUnavailable");
  const body = hasPassword
    ? passwordEnabledHTML()
    : canSetPassword
      ? passwordSetupHTML()
      : `<div class="account-security-note"><svg class="ui-icon" aria-hidden="true"><use href="icons.svg#info"></use></svg><span>${t("settings.passwordStatusUnavailableCopy")}</span></div>`;
  return `<section id="settings-account" class="card section-card account-security-section settings-major-section" tabindex="-1"><div class="account-security-head"><div><span class="eyebrow">${t("settings.account")}</span><h2>${t("settings.signInSecurity")}</h2><p id="account-security-copy" class="muted">${canSetPassword ? t("settings.ssoPasswordCopy") : t("settings.passwordSecurityCopy")}</p></div><span id="password-signin-status" class="account-security-status ${statusClass}">${statusText}</span></div><div id="account-security-body">${body}</div></section>`;
}

function passwordSetupHTML() {
  return `<form id="password-setup-form" class="password-setup-form"><div class="settings-fields password-fields"><label>${t("settings.newPassword")}<input name="new_password" type="password" minlength="6" maxlength="72" autocomplete="new-password" required></label><label>${t("settings.confirmPassword")}<input name="confirm_password" type="password" minlength="6" maxlength="72" autocomplete="new-password" required></label></div><p class="muted password-help">${t("settings.passwordRequirement")}</p><div class="password-setup-actions"><span id="password-setup-state" class="password-setup-state" role="status" aria-live="polite"></span><button class="primary" type="submit">${t("settings.createPassword")}</button></div></form>`;
}

function passwordEnabledHTML() {
  return passwordChangeHTML();
}

function passwordChangeHTML() {
  return `<form id="password-change-form" class="password-setup-form"><p class="account-security-inline-copy"><svg class="ui-icon" aria-hidden="true"><use href="icons.svg#check"></use></svg><span>${t("settings.passwordEnabledCopy")}</span></p><div class="settings-fields password-fields"><label>${t("settings.currentPassword")}<input name="current_password" type="password" minlength="6" maxlength="72" autocomplete="current-password" required></label><label>${t("settings.newPassword")}<input name="new_password" type="password" minlength="6" maxlength="72" autocomplete="new-password" required></label><label>${t("settings.confirmPassword")}<input name="confirm_password" type="password" minlength="6" maxlength="72" autocomplete="new-password" required></label></div><p class="muted password-help">${t("settings.passwordChangeCopy")}</p><div class="password-setup-actions"><span id="password-change-state" class="password-setup-state" role="status" aria-live="polite"></span><button class="secondary" type="submit">${t("settings.changePassword")}</button></div></form>`;
}

function bindPasswordSecurity({ send, showToast }) {
  const setupForm = document.getElementById("password-setup-form");
  if (setupForm) {
    setupForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const data = new FormData(setupForm);
      const password = String(data.get("new_password") || "");
      const confirmation = String(data.get("confirm_password") || "");
      const state = document.getElementById("password-setup-state");
      const submit = setupForm.querySelector('button[type="submit"]');
      if (password !== confirmation) {
        state.textContent = t("settings.passwordMismatch");
        state.className = "password-setup-state error";
        setupForm.elements.confirm_password.focus();
        return;
      }
      submit.disabled = true;
      submit.textContent = t("settings.creatingPassword");
      state.textContent = t("settings.creatingPassword");
      state.className = "password-setup-state saving";
      try {
        await send("auth.password.create", { password });
        const badge = document.getElementById("password-signin-status");
        if (badge) {
          badge.textContent = t("settings.passwordEnabled");
          badge.className = "account-security-status enabled";
        }
        const copy = document.getElementById("account-security-copy");
        if (copy) copy.textContent = t("settings.passwordSecurityCopy");
        const body = document.getElementById("account-security-body");
        if (body) body.innerHTML = passwordEnabledHTML();
        bindPasswordSecurity({ send, showToast });
        showToast(t("settings.passwordCreated"), "success");
      } catch (error) {
        state.textContent = error.message || String(error);
        state.className = "password-setup-state error";
        submit.disabled = false;
        submit.textContent = t("settings.createPassword");
      }
    });
  }

  const changeForm = document.getElementById("password-change-form");
  if (changeForm) {
    changeForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const data = new FormData(changeForm);
      const currentPassword = String(data.get("current_password") || "");
      const newPassword = String(data.get("new_password") || "");
      const confirmation = String(data.get("confirm_password") || "");
      const state = document.getElementById("password-change-state");
      const submit = changeForm.querySelector('button[type="submit"]');
      if (newPassword !== confirmation) {
        state.textContent = t("settings.passwordMismatch");
        state.className = "password-setup-state error";
        changeForm.elements.confirm_password.focus();
        return;
      }
      submit.disabled = true;
      submit.textContent = t("settings.changingPassword");
      state.textContent = t("settings.changingPassword");
      state.className = "password-setup-state saving";
      try {
        await send("auth.password.change", { currentPassword, newPassword });
        changeForm.reset();
        state.textContent = t("settings.passwordChanged");
        state.className = "password-setup-state saved";
        showToast(t("settings.passwordChanged"), "success");
      } catch (error) {
        state.textContent = error.message || String(error);
        state.className = "password-setup-state error";
      } finally {
        submit.disabled = false;
        submit.textContent = t("settings.changePassword");
      }
    });
  }
}

function bindSettingsNavigation() {
  document.querySelectorAll("[data-settings-target]").forEach((button) => {
    button.addEventListener("click", () => {
      const target = document.getElementById(button.dataset.settingsTarget || "");
      if (!target) return;
      const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      target.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
    });
  });
}

function settingsFormSignature(form) {
  return JSON.stringify([...new FormData(form).entries()]);
}

async function ensureSmartCapturePermission(enabled) {
  if (!enabled) return;
  const granted = await chrome.permissions.request({ origins: ["https://*/*"] });
  if (!granted) throw new Error(t("settings.permissionSelection"));
}

function progressStat(value, label, copy = "") {
  return `<section class="progress-stat" role="listitem"><strong>${escapeText(value)}</strong><span>${escapeText(label)}</span>${copy ? `<small>${escapeText(copy)}</small>` : ""}</section>`;
}

function progressTodayPlan(progress, workload) {
  const current = progress?.today_plan && typeof progress.today_plan === "object" ? progress.today_plan : null;
  const introducedNew = Math.max(0, Number(current?.introduced_new ?? progress?.new_today ?? 0));
  const completedReviews = Math.max(0, Number(current?.completed_cards ?? current?.completed_reviews ?? (Number(progress?.reviews_today || 0) - introducedNew)));
  const remainingReviews = Math.max(0, Number(current?.remaining_cards ?? current?.remaining_reviews ?? workload?.[0]?.count ?? 0));
  const plannedNew = Math.max(0, Number(current?.planned_new ?? workload?.[0]?.planned_new ?? 0));
  const completed = Math.max(0, Number(current?.completed ?? completedReviews));
  const total = Math.max(completed, Number(current?.total ?? (completed + remainingReviews + plannedNew)));
  return { completedReviews, introducedNew, remainingReviews, plannedNew, completed, total };
}

function workloadDayHTML(day, index, max, todayPlan = {}) {
  const reviews = Math.max(0, Number(day?.count || 0));
  const plannedNew = Math.max(0, Number(day?.planned_new || 0));
  const remaining = reviews + plannedNew;
  const isToday = index === 0;
  const todayTotal = isToday ? Math.max(0, Number(todayPlan.total || 0)) : 0;
  const todayCompleted = isToday ? Math.min(todayTotal, Math.max(0, Number(todayPlan.completed || 0))) : 0;
  const displayTotal = isToday && todayTotal > 0 ? todayTotal : remaining;
  const barHeight = displayTotal > 0 ? Math.max(10, Math.round((displayTotal / max) * 100)) : 0;
  const progressPercent = todayTotal > 0 ? Math.round((todayCompleted / todayTotal) * 100) : 0;
  const isComplete = isToday && todayTotal > 0 && todayCompleted >= todayTotal;
  const hasProgress = isToday && todayTotal > 0;
  const weekday = shortDay(day?.date);
  const spokenDay = isToday ? t("progress.upcoming.today") : weekday;
  const ariaLabel = hasProgress
    ? t("progress.upcoming.todayProgressA11y", { day: spokenDay, completed: todayCompleted, total: todayTotal, reviews, new: plannedNew })
    : t("progress.upcoming.dayA11y", { day: spokenDay, reviews, new: plannedNew });
  const classes = `workload-day${isToday ? " is-today" : ""}${hasProgress ? " has-progress" : ""}${isComplete ? " is-complete" : ""}`;
  const primaryValue = isComplete ? t("progress.upcoming.done") : hasProgress ? `${todayCompleted}/${todayTotal}` : remaining;
  const mix = isComplete ? t("progress.upcoming.doneToday") : `${reviews} ${t("progress.upcoming.reviewShort")} · ${plannedNew} ${t("progress.upcoming.newShort")}`;
  const progressFill = hasProgress ? `<span class="workload-bar-completed" style="height:${progressPercent}%"></span>` : "";
  return `<div class="${classes}" role="listitem" aria-label="${escapeText(ariaLabel)}"><div class="workload-bar-wrap" aria-hidden="true"><span class="workload-bar${displayTotal === 0 ? " is-empty" : ""}" style="height:${barHeight}%">${progressFill}</span></div><strong>${escapeText(primaryValue)}</strong><span class="workload-day-mix">${escapeText(mix)}</span><small>${escapeText(weekday)}</small><span class="workload-today">${isToday ? t("progress.upcoming.today") : ""}</span></div>`;
}

function healthStat(value, label, copy) {
  return `<div class="health-stat" role="listitem"><strong>${escapeText(value)}</strong><span>${escapeText(label)}</span><small>${escapeText(copy)}</small></div>`;
}

function themeChoice(value, label, copy, current) {
  const checked = String(current || "system").toLowerCase() === value;
  const icon = value === "light" ? "sun" : value === "dark" ? "moon" : "monitor";
  return `<label class="theme-choice"><input name="theme_mode" type="radio" value="${value}" ${checked ? "checked" : ""}><svg class="ui-icon" aria-hidden="true"><use href="icons.svg#${icon}"></use></svg><span><strong>${label}</strong><small>${copy}</small></span></label>`;
}

function practiceToggle(name, title, copy, checked) {
  return `<label class="toggle-row"><input name="${name}" type="checkbox" ${checked ? "checked" : ""}><span><strong>${escapeText(title)}</strong><small>${escapeText(copy)}</small></span></label>`;
}

function shortDay(value) {
  const date = new Date(`${value}T00:00:00`);
  return Number.isFinite(date.getTime()) ? getI18n().formatWeekday(date, { weekday: "short" }) : value;
}

function escapeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
