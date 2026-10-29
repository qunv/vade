import { detailRoute, libraryRoute, parseRoute, safeReturnRoute } from "./lib/router.js";
import { initializeTheme } from "./lib/theme.js";
import { getI18n, initializeI18n } from "./lib/i18n.js";
import { buildCloze, checkPracticeAnswer, primaryPracticeMeaning } from "./lib/practice.js";
import { articleExpressionSelection, groupedReadingArticles, readingLearningCue, readingRecommendedPicks, readingTopicSummaries, readingTopics, readingSavedExpressionIDs } from "./lib/reading-ui.js";
import { speakText } from "./lib/pronunciation.js";
import { renderProgressView, renderSettingsView } from "./lib/app-secondary-views.js";
import { renderGrammarView } from "./lib/grammar-view.js";
import { renderIPAView } from "./lib/ipa-view.js";
import { mistakeTargetLabel, renderMistakeBankView } from "./lib/mistake-view.js";
import { buildDailyFocus, completionCoachCards, selectCoachReadingPick, visibleCoachCards } from "./lib/daily-coach.js";
import { practiceEvent } from "./lib/learning-signals.js";
import { sentenceUseEvidence } from "./lib/production-practice.js";
import { formatDueRelative, formatDueRelativeInline, formatReviewDate, formatReviewInterval, ratingLabel } from "./lib/review.js";
import { estimateStudyMinutes } from "./lib/today.js";
import { senseSynonyms } from "./lib/vocabulary-ui.js";
import { initializeTabNavigation } from "./lib/tab-navigation.js";
import { initializeExtensionReload, sendExtensionMessage } from "./lib/extension-messages.js";

await initializeI18n({ onChange: () => location.reload() });
await initializeTheme();

const view = document.getElementById("view");
initializeTabNavigation(view);
const t = (key, params = {}) => getI18n().t(key, params);
const tp = (key, count, params = {}) => getI18n().plural(key, count, params);
const toast = document.getElementById("toast");
const notifyExtensionUpdate = initializeExtensionReload(document.getElementById("extension-update-notice"));
let toastTimer = null;
let renderEpoch = 0;
let libraryState = { query: "", filter: "all", sort: "recent", total: 0, nextCursor: "", items: [], scrollY: 0, viewKey: "", restoreKey: "" };
let librarySearchTimer = null;
let libraryRequestEpoch = 0;
let readingState = { topic: "all", digest: null, openedArticles: new Set(), readArticles: new Set(), savedExpressions: new Map() };
let routeLoadingTimers = [];

window.addEventListener("hashchange", () => {
  document.querySelector(".mobile-utilities")?.removeAttribute("open");
  void render().then(() => view.focus({ preventScroll: true }));
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && document.querySelector(".mobile-utilities[open]")) {
    document.querySelector(".mobile-utilities").removeAttribute("open");
    document.querySelector(".mobile-utilities > summary")?.focus();
  }
});
document.addEventListener("click", (event) => {
  const menu = document.querySelector(".mobile-utilities[open]");
  if (menu && !menu.contains(event.target)) menu.removeAttribute("open");
});
document.getElementById("skip-to-content")?.addEventListener("click", () => view.focus());
if (!location.hash) location.hash = "#/home";
await render();

async function render() {
  const epoch = ++renderEpoch;
  clearRouteLoadingTimers();
  const auth = await send("auth.status").catch(() => ({ authenticated: false }));
  if (epoch !== renderEpoch) return;
  if (!auth.authenticated) {
    await renderSignIn();
    if (epoch !== renderEpoch) return;
    setActiveNav("");
    return;
  }
  const route = parseRoute(location.hash);
  const navName = route.name === "detail" ? "library" : route.name;
  setActiveNav(navName);
  if (route.name !== "review") renderRouteLoading(route.name, epoch);
  try {
    if (route.name === "reading") return await renderReading(epoch);
    if (route.name === "library") return await renderLibrary(route);
    if (route.name === "detail") return await renderDetail(route.id, route.tab);
    if (route.name === "review") {
      location.href = chrome.runtime.getURL("review.html");
      return;
    }
    if (route.name === "grammar") return await renderGrammarView({ view, send, initialSection: route.tab, initialTopicId: route.topicId, initialGroupId: route.groupId });
    if (route.name === "ipa") return await renderIPAView({ view, send, initialSection: route.tab });
    if (route.name === "mistakes") return await renderMistakeBankView({ view, send });
    if (route.name === "progress") return await renderProgressView({ view, send });
    if (route.name === "settings") return await renderSettingsView({ view, send, showToast });
    return await renderHome(epoch);
  } catch (error) {
    clearRouteLoadingTimers();
    if (epoch === renderEpoch) renderError(error);
  }
}

function clearRouteLoadingTimers() {
  for (const timer of routeLoadingTimers) clearTimeout(timer);
  routeLoadingTimers = [];
}

function renderRouteLoading(routeName, epoch = renderEpoch) {
  if (routeName === "reading") {
    renderReadingLoading(epoch);
    return;
  }
  const labels = {
    home: [t("nav.today"), t("route.home.loading")],
    library: [t("nav.library"), t("route.library.loading")],
    detail: [t("route.detail.eyebrow"), t("route.detail.loading")],
    grammar: [t("nav.grammar"), t("route.grammar.loading")],
    ipa: [t("nav.ipa"), t("route.ipa.loading")],
    mistakes: [t("mistakes.eyebrow"), t("route.mistakes.loading")],
    progress: [t("nav.progress"), t("route.progress.loading")],
    settings: [t("nav.settings"), t("route.settings.loading")]
  };
  const [eyebrow, title] = labels[routeName] || ["Vade", t("route.fallback.loading")];
  view.innerHTML = `<section class="route-loading" role="status" aria-live="polite" aria-busy="true"><span class="eyebrow">${escapeText(eyebrow)}</span><h1>${escapeText(title)}</h1><div class="loading-skeleton"><span></span><span></span><span></span></div></section>`;
}

function renderReadingLoading(epoch) {
  const phases = [
    t("reading.prepLoading"),
    t("reading.prepWaiting"),
    t("reading.prepSlow")
  ];
  view.innerHTML = `
    <section class="route-loading reading-prep" data-route-loading="reading" role="status" aria-live="polite" aria-busy="true">
      <div class="reading-prep-grid">
        <div class="reading-prep-copy">
          <span class="eyebrow">${t("reading.eyebrow")}</span>
          <h1>${t("reading.prepTitle")}</h1>
          <p class="reading-prep-lead">${t("reading.prepCopy")}</p>
          <div class="reading-prep-status">
            <span class="reading-prep-pulse" aria-hidden="true"><i></i><i></i><i></i></span>
            <div><strong id="reading-prep-phase">${phases[0]}</strong><small>${t("reading.prepNote")}</small></div>
          </div>
        </div>
        <div class="reading-prep-visual" aria-hidden="true">
          <div class="reading-prep-paper paper-back"><span></span><span></span><span></span></div>
          <div class="reading-prep-paper paper-middle"><span></span><span></span><span></span></div>
          <div class="reading-prep-paper paper-front">
            <span class="reading-prep-kicker"></span>
            <span class="reading-prep-line wide"></span>
            <span class="reading-prep-line"></span>
            <span class="reading-prep-line short"></span>
            <div class="reading-prep-tags"><i></i><i></i><i></i></div>
            <span class="reading-prep-scan"></span>
          </div>
        </div>
      </div>
    </section>`;
  // The endpoint does not stream backend stages. Describe elapsed waiting,
  // rather than claiming a particular enrichment step is happening.
  const delays = [1300, 7000];
  for (let index = 1; index < phases.length; index += 1) {
    routeLoadingTimers.push(setTimeout(() => {
      if (epoch !== renderEpoch || parseRoute(location.hash).name !== "reading") return;
      const phase = document.getElementById("reading-prep-phase");
      if (phase) phase.textContent = phases[index];
    }, delays[index - 1]));
  }
}

async function renderSignIn(signup = false) {
  const providers = await send("auth.sso.providers").catch(() => ({}));
  const enabledProviders = ["google", "apple"].filter((provider) => providers?.[provider] === true);
  view.innerHTML = `
    <section class="card signin-card">
      <span class="eyebrow">${t(signup ? "auth.getStarted" : "auth.welcomeBack")}</span>
      <h1 id="app-auth-heading">${t(signup ? "auth.createAccount" : "auth.continueLearning")}</h1>
      <p class="muted">${t(signup ? "auth.signupDescription" : "auth.continueDescription")}</p>
      <form id="app-signin" class="form" aria-labelledby="app-auth-heading">
        ${signup ? `<label>${t("auth.displayName")}<input name="displayName" autocomplete="name" maxlength="256" required></label>` : ""}
        <label>${t("auth.email")}<input name="email" type="email" autocomplete="username" maxlength="320" required></label>
        <label>${t("auth.password")}<input name="password" type="password" autocomplete="${signup ? "new-password" : "current-password"}" maxlength="72" ${signup ? 'minlength="6" aria-describedby="app-password-hint"' : ""} required>${signup ? `<small id="app-password-hint" class="muted">${t("auth.passwordHint")}</small>` : ""}</label>
        <button class="primary" type="submit">${t(signup ? "auth.createAccount" : "auth.signIn")}</button>
      </form>
      <div class="auth-switch"><span>${t(signup ? "auth.haveAccount" : "auth.newHere")}</span><button id="app-toggle-auth" type="button" class="text-button" aria-controls="app-signin">${t(signup ? "auth.signIn" : "auth.createAccount")}</button></div>
      ${enabledProviders.length ? `<div class="sso-options"><div class="auth-divider"><span>${t("auth.orContinueWith")}</span></div><div class="sso-buttons">${enabledProviders.map((provider) => `<button type="button" class="secondary sso-button" data-sso-provider="${provider}"><svg class="sso-brand-icon" aria-hidden="true"><use href="icons.svg#${provider}"></use></svg><span>${provider === "google" ? t("auth.continueGoogle") : t("auth.continueApple")}</span></button>`).join("")}</div></div>` : ""}
    </section>`;
  document.getElementById("app-signin").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const submit = form.querySelector('button[type="submit"]');
    await withBusyButton(submit, t(signup ? "auth.creatingAccount" : "auth.signingIn"), async () => {
      const toggle = document.getElementById("app-toggle-auth");
      toggle.disabled = true;
      try {
        if (signup) {
          await send("auth.signup", { displayName: data.get("displayName"), email: data.get("email"), password: data.get("password") });
          form.reset();
          await renderSignIn();
          document.querySelector('#app-signin [name="email"]').value = data.get("email");
          document.querySelector('#app-signin [name="password"]').focus();
          showToast(t("auth.accountCreated"), "success");
          return;
        }
        await send("auth.signin", { email: data.get("email"), password: data.get("password") });
        showToast(t("auth.signedIn"), "success");
        await render();
      } catch (error) {
        if (error.code !== "EXTENSION_UPDATE_REQUIRED") showToast(error.message || String(error), "error");
      } finally {
        form.querySelector('[name="password"]').value = "";
        toggle.disabled = false;
      }
    });
  });
  document.getElementById("app-toggle-auth").addEventListener("click", async (event) => {
    event.currentTarget.disabled = true;
    const email = document.querySelector('#app-signin [name="email"]').value;
    document.getElementById("app-signin").reset();
    await renderSignIn(!signup);
    document.querySelector('#app-signin [name="email"]').value = email;
    document.querySelector(`#app-signin [name="${signup ? "email" : "displayName"}"]`).focus();
  });
  for (const button of document.querySelectorAll("[data-sso-provider]")) {
    button.addEventListener("click", () => void withBusyButton(button, t("common.opening"), async () => {
      try {
        await send("auth.sso.signin", { provider: button.dataset.ssoProvider });
        showToast(t("auth.signedIn"), "success");
        await render();
      } catch (error) {
        showToast(error.message || String(error), "error");
      }
    }));
  }
}

async function renderHome(epoch) {
  const [home, mistakeResponse, sessionStatus, lastSummary] = await Promise.all([
    send("home.get"),
    send("practice.mistakes", { query: { limit: 20 } }).catch(() => ({ items: [] })),
    send("review.session.peek").catch(() => null),
    send("review.session.summary").catch(() => null)
  ]);
  if (epoch !== renderEpoch) return;
  const mistakes = Array.isArray(mistakeResponse?.items) ? mistakeResponse.items : [];
  const basePlan = buildDailyFocus({ home, mistakes, labelForMistake: mistakeTargetLabel });
  const recent = Array.isArray(home?.recent) ? home.recent.slice(0, 2) : [];
  const due = Number(home?.due_count || 0);
  const newAvailable = Number(home?.new_available || 0);
  const introducedToday = Number(home?.introduced_today || 0);
  const dailyLimit = Number(home?.preferences?.new_cards_per_day || 0);
  const activeSession = sessionStatus && Number(sessionStatus.remaining || 0) > 0 && Number(sessionStatus.total || 0) > 0;
  const firstUse = !activeSession && due === 0 && newAvailable === 0 && Number(home?.new_count || 0) === 0 && introducedToday === 0 && recent.length === 0 && !lastSummary;
  const coreMode = activeSession ? "resume" : due > 0 ? "due" : newAvailable > 0 ? "new" : firstUse ? "empty" : "complete";
  const hasCoreAction = coreMode !== "complete";
  const sessionTotal = activeSession ? Number(sessionStatus.total || 0) : 0;
  const sessionRemaining = activeSession ? Number(sessionStatus.remaining || 0) : 0;
  const sessionDone = Math.max(0, sessionTotal - sessionRemaining);
  const commitmentCount = coreMode === "resume" ? sessionRemaining : coreMode === "due" ? due : coreMode === "new" ? newAvailable : 0;
  const commitmentMinutes = estimateStudyMinutes({
    count: commitmentCount,
    mode: coreMode === "new" ? "new" : "review",
    sessionStatus: activeSession ? sessionStatus : null,
    lastSummary
  });
  const commitmentTime = commitmentMinutes ? tp("home.aboutMinutes", commitmentMinutes, { count: commitmentMinutes }) : "";
  const commitmentMeta = coreMode === "resume"
    ? t("home.resumeCommitment", { count: sessionRemaining, time: commitmentTime })
    : coreMode === "due"
      ? tp("home.dueCommitment", due, { count: due, time: commitmentTime })
      : coreMode === "new"
        ? tp("home.newCommitment", newAvailable, { count: newAvailable, time: commitmentTime })
        : "";
  const todayMetrics = coreMode === "resume"
    ? [
        { value: sessionRemaining, label: t("home.cardsLeft") },
        { value: `${sessionDone}/${sessionTotal}`, label: t("home.sessionDone") }
      ]
    : coreMode === "due"
      ? [
          { value: due, label: t("home.dueNow") },
          ...(newAvailable > 0 ? [{ value: newAvailable, label: t("home.newAfterReviews") }] : [])
        ]
      : coreMode === "new"
        ? [
            { value: newAvailable, label: t("home.newAvailable") },
            ...(dailyLimit > 0 ? [{ value: `${introducedToday}/${dailyLimit}`, label: t("home.newStudiedToday") }] : [])
          ]
        : introducedToday > 0
          ? [{ value: introducedToday, label: t("home.newStudiedToday") }]
          : [];
  const headline = firstUse ? t("home.firstHeadline") : activeSession
    ? t("home.resumeHeadline")
    : due
      ? tp("home.dueReady", due)
      : newAvailable
        ? tp("home.newReady", newAvailable)
        : t("home.caughtUp");
  const supporting = activeSession
    ? t("home.resumeSupport", { done: sessionDone, total: sessionTotal })
    : due
      ? t("home.supportDue")
      : newAvailable
        ? t("home.supportNew")
        : t("home.supportNone");
  const focusEyebrow = firstUse ? t("home.firstEyebrow") : coreMode === "complete" ? t("home.completeEyebrow") : t("home.nextStep");
  const focusTitle = firstUse ? t("home.firstTitle") : coreMode === "resume"
    ? t("home.resumeTitle")
    : coreMode === "complete"
      ? t("home.completeTitle")
      : coreMode === "new"
        ? t("home.newCoreTitle")
        : t("home.studyWhatMatters");
  const focusCopy = firstUse ? t("home.firstCopy") : coreMode === "resume"
    ? t("home.resumeCopy", { remaining: sessionRemaining, total: sessionTotal })
    : coreMode === "complete"
      ? t("home.completeCopy")
      : coreMode === "new"
        ? t("home.newCoreCopy")
        : t("home.studyCopy");
  const primaryAction = firstUse ? t("home.firstAction") : coreMode === "resume" ? t("study.continue") : coreMode === "new" ? t("study.learnNew") : t("study.startReviews");
  view.innerHTML = `
    <header class="today-head"><span class="eyebrow">${t("home.today")}</span><h1>${headline}</h1>${coreMode === "complete" ? `<p class="muted">${supporting}</p>` : ""}</header>
    <section class="card today-focus${hasCoreAction ? "" : " caught-up"}" data-core-mode="${coreMode}">
      <div class="today-focus-main">
        <div class="today-focus-copy"><span class="eyebrow">${focusEyebrow}</span><h2>${focusTitle}</h2><p>${focusCopy}</p>${commitmentMeta ? `<div class="today-commitment">${escapeText(commitmentMeta)}</div>` : ""}</div>
        ${hasCoreAction ? `<div class="hero-actions"><a class="primary" href="${firstUse ? "#/reading" : "#/review"}"${coreMode === "due" ? ` data-start-study="due"` : ""}>${primaryAction}</a></div>` : ""}
      </div>
      ${todayMetrics.length ? `<div class="today-numbers" aria-label="${escapeText(t("home.availabilityA11y"))}">${todayMetrics.map((metric) => `<span><strong>${escapeText(metric.value)}</strong><small>${escapeText(metric.label)}</small></span>`).join("")}</div>` : ""}
    </section>
    <section id="daily-coach" class="daily-coach" hidden></section>
    <section class="recent-section today-recent"><div class="page-head compact-head"><div><span class="eyebrow">${t("library.title")}</span><h2>${t("library.recentlySaved")}</h2></div><a class="ghost" href="#/library">${t("common.seeAll")}</a></div><div id="home-recent" class="word-list compact-word-list"></div></section>`;
  const target = document.getElementById("home-recent");
  if (recent.length) target.replaceChildren(...recent.map(buildWordRow));
  else target.innerHTML = `<div class="today-recent-empty"><strong>${t("home.emptyTitle")}</strong><span>${t("home.emptyCopy")}</span></div>`;
  document.querySelector('[data-start-study="due"]')?.addEventListener("click", async (event) => {
    event.preventDefault();
    const link = event.currentTarget;
    if (link.getAttribute("aria-busy") === "true") return;
    link.setAttribute("aria-busy", "true");
    try {
      await send("review.session.startDue");
      location.href = chrome.runtime.getURL("review.html");
    } catch (error) {
      link.removeAttribute("aria-busy");
      showToast(error.message || String(error), "error");
    }
  });
  renderDailyCoach(basePlan, coreMode);
  void send("reading.today").then((digest) => {
    if (epoch !== renderEpoch || parseRoute(location.hash).name !== "home") return;
    const readingPick = selectCoachReadingPick(digest);
    if (!readingPick) return;
    const plan = buildDailyFocus({ home, mistakes, readingPick, labelForMistake: mistakeTargetLabel });
    renderDailyCoach(plan, coreMode);
  }).catch(() => {});
}

function renderDailyCoach(plan, coreMode) {
  const root = document.getElementById("daily-coach");
  if (!root) return;
  const cards = (coreMode === "due" ? visibleCoachCards(plan) : completionCoachCards(plan)).slice(0, 2);
  if (!cards.length) {
    root.hidden = true;
    root.replaceChildren();
    return;
  }
  root.hidden = false;
  const afterDue = coreMode === "due";
  const optionalOnly = coreMode !== "due";
  const coachCopy = afterDue ? t("coach.afterStudyCopy") : coreMode === "complete" ? t("coach.completeCopy") : t("coach.copy");
  root.innerHTML = `
    <div class="daily-coach-head">
      <div><span class="eyebrow">${optionalOnly ? t("coach.optionalEyebrow") : t("coach.eyebrow")}</span><h2>${afterDue ? t("coach.afterStudyTitle") : coreMode === "complete" ? t("coach.completeTitle") : t("coach.title")}</h2></div>
      <details class="daily-coach-explain"><summary>${t("coach.explainSummary")}</summary><div><p>${coachCopy}</p><a href="#/mistakes">${t("coach.openSignals")}</a></div></details>
    </div>
    <ol class="daily-coach-list">${cards.map((card, index) => dailyCoachCard(card, optionalOnly ? null : index + 2)).join("")}</ol>`;
}

function dailyCoachCard(card, step) {
  const stepMarkup = step == null ? "" : `<span class="daily-coach-step">${t("coach.step", { step })}</span>`;
  if (card.kind === "reading") {
    return `<li><a class="daily-coach-card reading${step == null ? " optional-card" : ""}" href="${card.href}">${stepMarkup}<div><span class="eyebrow">${t("coach.input")}</span><strong>${escapeText(card.title)}</strong><small class="daily-coach-evidence">${t("coach.readingShort")}${card.source ? ` · ${escapeText(card.source)}` : ""}</small></div><span class="daily-coach-action">${t("coach.read")}</span></a></li>`;
  }
  const labelKey = `coach.skill.${card.bucket}`;
  const reason = card.recentWrong > 0
    ? tp("coach.reasonRecentShort", card.recentWrong, { count: card.recentWrong })
    : t("coach.reasonHistoryShort", { mistakes: card.mistakes, attempts: card.attempts });
  return `<li><a class="daily-coach-card recovery${step == null ? " optional-card" : ""}" href="${card.href}">${stepMarkup}<div><span class="eyebrow">${t(labelKey)}</span><strong>${escapeText(card.label)}</strong><small class="daily-coach-evidence">${escapeText(reason)}</small></div><span class="daily-coach-action">${t("coach.practice")}</span></a></li>`;
}

async function renderReading(epoch) {
  const digest = await send("reading.today");
  if (epoch !== renderEpoch) return;
  clearRouteLoadingTimers();
  if (readingState.digest?.date && readingState.digest.date !== digest?.date) {
    readingState.openedArticles.clear();
    readingState.readArticles.clear();
    readingState.savedExpressions.clear();
  }
  readingState.digest = digest;
  for (const article of Array.isArray(digest?.articles) ? digest.articles : []) {
    const articleID = String(article?.id || "");
    if (!articleID) continue;
    const saved = new Set(readingState.savedExpressions.get(articleID) || []);
    for (const expressionID of readingSavedExpressionIDs(article)) saved.add(expressionID);
    if (saved.size) readingState.savedExpressions.set(articleID, saved);
  }
  const availableTopics = readingTopics(digest?.articles || [], digest?.topics || []);
  if (readingState.topic !== "all" && !availableTopics.includes(readingState.topic)) readingState.topic = "all";
  renderReadingDigest(digest);
}

function renderReadingDigest(digest) {
  const articles = Array.isArray(digest?.articles) ? digest.articles : [];
  const topicSummaries = readingTopicSummaries(articles, digest?.topics || []);
  const selectedTopic = readingState.topic || "all";
  const selectedTopicLabel = topicSummaries.find((summary) => summary.key === selectedTopic)?.topic || selectedTopic;
  const selectedGroups = selectedTopic === "all" ? [] : groupedReadingArticles(articles, selectedTopic, digest?.topics || []);
  const scopedArticles = selectedTopic === "all" ? articles : selectedGroups.flatMap((group) => group.articles);
  const topPicks = readingRecommendedPicks(scopedArticles, 3);
  const primaryPick = topPicks[0] || null;
  const secondaryPicks = topPicks.slice(1, 3);
  const topIDs = new Set(topPicks.map((article) => String(article?.id || "")));
  const remaining = scopedArticles.filter((article) => !topIDs.has(String(article?.id || "")));
  const groups = groupedReadingArticles(remaining, selectedTopic, digest?.topics || []);
  const startEyebrow = selectedTopic === "all" ? t("reading.bestPicks") : t("reading.bestInTopic", { topic: readingTopicLabel(selectedTopicLabel) });
  const startCopy = selectedTopic === "all" ? t("reading.bestPicksCopy") : t("reading.bestInTopicCopy");
  const secondaryHeading = selectedTopic === "all" ? t("reading.twoMore") : t("reading.moreInTopic", { topic: readingTopicLabel(selectedTopicLabel) });
  const pickLabel = selectedTopic === "all" ? t("reading.pickOfDay") : t("reading.topicPick");
  const headerMeta = primaryPick
    ? t("reading.recommendedReadMeta", { time: t("reading.readingTime", { minutes: primaryPick?.reading_minutes || 0 }) })
    : tp("reading.storyCount", articles.length, { count: articles.length });
  view.innerHTML = `
    <header class="reading-head"><span class="eyebrow">${t("reading.eyebrow")}</span><h1>${t("reading.title")}</h1><p class="muted">${t("reading.description")}</p><div class="reading-head-context"><span>${escapeText(formatReadingDate(digest?.date))}</span><span aria-hidden="true">·</span><span>${escapeText(headerMeta)}</span></div></header>
    <details class="reading-principle"><summary>${iconMarkup("info", "sm")}<strong>${t("reading.principleTitle")}</strong>${iconMarkup("chevron-down", "sm")}</summary><p>${t("reading.principleCopy")}</p></details>
    ${digest?.recent_fallback ? `<div class="reading-recent-fallback" role="status">${t("reading.recentFallback")}</div>` : ""}
    ${digest?.stale ? `<div class="reading-stale" role="status">${t("reading.stale")}</div>` : ""}
    ${articles.length ? `
      ${primaryPick ? `<section class="reading-section reading-start"><div class="reading-start-grid${secondaryPicks.length ? "" : " single"}"><div class="reading-start-primary-head"><span class="eyebrow">${escapeText(startEyebrow)}</span><h2>${escapeText(startCopy)}</h2></div>${secondaryPicks.length ? `<div class="reading-secondary-heading"><strong>${escapeText(secondaryHeading)}</strong></div>` : ""}${readingFeatureArticleHTML(primaryPick, pickLabel)}${secondaryPicks.length ? `<aside class="reading-secondary-picks" aria-label="${escapeText(secondaryHeading)}">${secondaryPicks.map(readingSecondaryPickHTML).join("")}</aside>` : ""}</div></section>${readingStopHTML(primaryPick)}` : ""}
      ${topicSummaries.length ? `<section class="reading-live-topics" aria-labelledby="reading-live-topics-title"><div class="reading-live-topics-head"><div><span class="eyebrow">${t("reading.liveTopics")}</span><h2 id="reading-live-topics-title">${t("reading.liveTopicsTitle")}</h2></div><p>${t("reading.liveTopicsCopy")}</p></div><div class="reading-live-topic-grid" role="group" aria-label="${escapeText(t("reading.filterA11y"))}"><button type="button" class="reading-live-topic-card${selectedTopic === "all" ? " active" : ""}" data-reading-topic="all" aria-pressed="${selectedTopic === "all"}"><span class="reading-live-topic-name">${t("reading.allTopics")}</span><span class="reading-live-topic-stats">${escapeText(tp("reading.storyCount", articles.length, { count: articles.length }))}</span></button>${topicSummaries.slice(0, 6).map((summary) => readingLiveTopicHTML(summary, selectedTopic)).join("")}</div></section>` : ""}
      ${groups.length ? `<section class="reading-section"><div class="reading-section-head"><div><span class="eyebrow">${t("reading.moreStories")}</span><h2>${selectedTopic === "all" ? t("reading.allTopics") : escapeText(readingTopicLabel(selectedTopicLabel))}</h2></div></div><div class="reading-groups">${groups.map((group) => `<section class="reading-topic-group"><div class="reading-topic-heading"><h3>${escapeText(readingTopicLabel(group.label || group.topic) || t("reading.otherStories"))}</h3><span>${getI18n().formatNumber(group.articles.length)}</span></div><div class="card reading-list">${group.articles.map(readingArticleRowHTML).join("")}</div></section>`).join("")}</div></section>` : ""}` : `
      <section class="card empty reading-empty"><div class="empty-icon">Aa</div><strong>${t("reading.emptyTitle")}</strong><span class="muted">${t("reading.emptyCopy")}</span></section>`}
    <details class="topic-evidence reading-method"><summary>${iconMarkup("info", "sm")}<span>${t("reading.methodTitle")}</span></summary><div class="topic-evidence-body"><p>${t("reading.methodCopy")}</p></div></details>
    ${readingExpressionDrawerHTML()}`;

  for (const topicButton of document.querySelectorAll("[data-reading-topic]")) {
    topicButton.addEventListener("click", () => {
      readingState.topic = topicButton.dataset.readingTopic || "all";
      renderReadingDigest(digest);
    });
  }
  bindReadingCards();
  bindReadingExpressionDrawer();
}

function readingStopHTML(article) {
  const articleID = String(article?.id || "");
  const completed = readingState.readArticles.has(articleID);
  return `<section class="reading-stop" data-reading-stop-for="${escapeText(articleID)}" role="status"${completed ? "" : " hidden"}>${iconMarkup("check", "sm")}<div><strong>${t("reading.stopTitle")}</strong><span>${t("reading.stopCopy")}</span></div></section>`;
}

function syncReadingStopState(articleID) {
  const stop = document.querySelector("[data-reading-stop-for]");
  if (!stop || stop.dataset.readingStopFor !== articleID) return;
  stop.hidden = !readingState.readArticles.has(articleID);
}

function readingLiveTopicHTML(summary, selectedTopic) {
  const topic = String(summary?.topic || "");
  const key = String(summary?.key || topic);
  const active = key === selectedTopic;
  const articleCount = Number(summary?.articleCount || 0);
  return `<button type="button" class="reading-live-topic-card${active ? " active" : ""}" data-reading-topic="${escapeText(key)}" aria-pressed="${active}"><span class="reading-live-topic-name">${escapeText(readingTopicLabel(topic))}</span><span class="reading-live-topic-stats">${escapeText(tp("reading.storyCount", articleCount, { count: articleCount }))}</span></button>`;
}

function readingFeatureArticleHTML(article, pickLabel = t("reading.pickOfDay")) {
  const expressions = Array.isArray(article?.expressions) ? article.expressions : [];
  return `<article class="card reading-feature-card${readingArticleStateClass(article)}" data-reading-article="${escapeText(article?.id || "")}">
    <div class="reading-card-top"><div class="reading-card-meta">${readingSourceMetaHTML(article, true)}</div><span class="reading-rank">${escapeText(pickLabel)}</span></div>
    <h3>${escapeText(article?.title || "")}</h3>
    ${article?.summary ? `<p class="reading-summary">${escapeText(article.summary)}</p>` : ""}
    <div class="reading-feature-actions"><a class="primary" data-reading-open href="${escapeText(article?.url || "#")}" target="_blank" rel="noopener noreferrer">${iconMarkup("external", "sm")}<span>${t("reading.readArticle")}</span></a>${readingStatusHTML(article)}</div>
    ${readingMetricsHTML(article)}
    ${expressions.length ? `<div class="reading-notice"><span class="reading-notice-label">${t("reading.noticeWhileReading")}</span><div class="reading-expression-preview" aria-label="${escapeText(tp("reading.expressionsToNotice", expressions.length, { count: expressions.length }))}">${expressions.slice(0, 3).map((expression) => `<span>${escapeText(expression?.text || "")}</span>`).join("")}</div><small>${t("reading.noticeCopy")}</small></div>` : ""}
    ${readingExpressionLauncherHTML(article, "feature")}
  </article>`;
}

function readingSecondaryPickHTML(article) {
  return `<article class="card reading-secondary-card${readingArticleStateClass(article)}" data-reading-article="${escapeText(article?.id || "")}">
    <div class="reading-card-meta">${readingSourceMetaHTML(article, true)}</div>
    <h3><a data-reading-open href="${escapeText(article?.url || "#")}" target="_blank" rel="noopener noreferrer">${escapeText(article?.title || "")}${iconMarkup("external", "sm")}</a></h3>
    ${article?.summary ? `<p class="reading-summary">${escapeText(article.summary)}</p>` : ""}
    <div class="reading-secondary-meta">${readingMetricsHTML(article)}${readingStatusHTML(article)}</div>
    ${readingExpressionLauncherHTML(article, "compact")}
  </article>`;
}

function readingArticleRowHTML(article) {
  return `<article class="reading-row${readingArticleStateClass(article)}" data-reading-article="${escapeText(article?.id || "")}">
    <div class="reading-row-main">
      <div class="reading-row-meta"><div class="reading-card-meta">${readingSourceMetaHTML(article, false)}</div><div class="reading-row-meta-actions">${readingMetricsHTML(article)}${readingExpressionLauncherHTML(article, "inline")}${readingStatusHTML(article)}</div></div>
      <div class="reading-row-copy"><h3><a data-reading-open href="${escapeText(article?.url || "#")}" target="_blank" rel="noopener noreferrer">${escapeText(article?.title || "")}${iconMarkup("external", "sm")}</a></h3>${article?.summary ? `<p class="reading-summary">${escapeText(article.summary)}</p>` : ""}</div>
    </div>
  </article>`;
}

function readingSourceMetaHTML(article, includeTopic) {
  const publisher = String(article?.publisher || "").trim();
  const published = article?.published_at ? getI18n().formatDate(new Date(article.published_at), { month: "short", day: "numeric" }) : "";
  const topic = readingTopicLabel(article?.topic || "");
  return `${includeTopic && topic ? `<span class="reading-topic-pill">${escapeText(topic)}</span>` : ""}${publisher ? `<span>${escapeText(publisher)}</span>` : ""}${published ? `<span>${escapeText(published)}</span>` : ""}`;
}

function readingMetricsHTML(article) {
  if (!readingArticleHasCapability(article, "local-learning-analysis")) return "";
  const cue = t(`reading.learningCue.${readingLearningCue(article)}`);
  return `<div class="reading-metrics" aria-label="${escapeText(cue)}"><span class="reading-metric primary-metric">${escapeText(cue)}</span><span class="reading-metric-text">${escapeText(article?.difficulty || "B2")} · ${escapeText(t("reading.readingTime", { minutes: article?.reading_minutes || 0 }))}</span></div>`;
}

function readingArticleHasCapability(article, capability) {
  const capabilities = article?.capabilities;
  if (!Array.isArray(capabilities)) return true;
  return capabilities.includes(capability);
}

function readingArticleStateClass(article) {
  const articleID = String(article?.id || "");
  if (readingState.readArticles.has(articleID)) return " is-read";
  if (readingState.openedArticles.has(articleID)) return " is-opened";
  return "";
}

function readingStatusHTML(article) {
  const articleID = String(article?.id || "");
  return `<div class="reading-status" data-reading-status>${readingStatusContentHTML(articleID)}</div>`;
}

function readingStatusContentHTML(articleID) {
  if (readingState.readArticles.has(articleID)) {
    return `<span class="reading-state">${iconMarkup("check", "sm")}${t("reading.read")}</span>`;
  }
  if (readingState.openedArticles.has(articleID)) {
    return `<span class="reading-state opened">${t("reading.opened")}</span><button type="button" class="reading-mark-read" data-reading-mark-read>${t("reading.markRead")}</button>`;
  }
  return "";
}

function readingExpressionLauncherHTML(article, variant = "compact") {
  const expressions = Array.isArray(article?.expressions) ? article.expressions : [];
  if (!expressions.length) return "";
  const articleID = String(article?.id || "");
  const savedCount = readingState.savedExpressions.get(articleID)?.size || 0;
  return `<button type="button" class="reading-expression-launcher ${variant}" data-reading-expressions-open data-reading-expression-article="${escapeText(articleID)}" aria-haspopup="dialog"><span>${escapeText(tp("reading.expressionsToNotice", expressions.length, { count: expressions.length }))}</span><span data-reading-vocab-saved class="reading-vocab-inline-saved${savedCount ? "" : " is-hidden"}">${escapeText(t("reading.savedInLibraryCount", { count: savedCount }))}</span>${iconMarkup("chevron-right", "sm")}</button>`;
}

function readingExpressionDrawerHTML() {
  return `<aside class="reading-expression-drawer" data-reading-expression-drawer hidden role="dialog" aria-modal="true" aria-labelledby="reading-expression-drawer-title">
    <div class="reading-expression-drawer-panel">
      <header class="reading-expression-drawer-head"><div><span class="eyebrow">${t("reading.afterReading")}</span><h2 id="reading-expression-drawer-title" tabindex="-1"></h2><p class="reading-expression-drawer-article" data-reading-expression-drawer-article></p><div class="reading-expression-drawer-meta" data-reading-expression-drawer-meta></div></div><button type="button" class="reading-expression-drawer-close" data-reading-expression-close aria-label="${escapeText(t("common.close"))}">${iconMarkup("x", "sm")}</button></header>
      <div class="reading-expression-drawer-body" data-reading-expression-drawer-body></div>
    </div>
  </aside>`;
}

function readingVocabularyBodyHTML(article, savedIDs) {
  const expressions = Array.isArray(article?.expressions) ? article.expressions : [];
  const savedCount = savedIDs.size;
  return `<div class="reading-vocabulary-body"><p class="reading-vocabulary-hint">${t("reading.vocabularyCopy")}</p><div class="reading-expression-list">${expressions.map((expression) => { const id = String(expression?.id || ""); const saved = savedIDs.has(id); const kind = String(expression?.kind || "WORD").toUpperCase(); const kindKey = kind === "COLLOCATION" ? "collocation" : kind === "PHRASE" ? "phrase" : kind === "IDIOM" ? "idiom" : "word"; return `<label class="reading-expression${saved ? " saved" : ""}"><input type="checkbox" data-reading-expression="${escapeText(id)}" aria-label="${escapeText(t("reading.expressionA11y", { expression: expression?.text || "" }))}" ${saved ? "checked disabled" : ""}><span><strong>${escapeText(expression?.text || "")}</strong>${readingExpressionMeaningHTML(expression)}<small>${escapeText([t(`reading.expressionKind.${kindKey}`), expression?.cefr_level || ""].filter(Boolean).join(" · "))}</small></span></label>`; }).join("")}</div><div class="reading-save-row"><span class="reading-selection-state" role="status" aria-live="polite">${savedCount ? t("reading.savedCount", { count: savedCount }) : t("reading.noneSelected")}</span><button type="button" class="primary reading-save" disabled>${t("reading.addSelected")}</button></div></div>`;
}

function readingExpressionMeaningHTML(expression) {
  const meaning = String(expression?.meaning || "").trim();
  const language = String(expression?.meaning_language || "").trim();
  return meaning ? `<span class="reading-expression-meaning"${language ? ` lang="${escapeText(language)}"` : ""}>${escapeText(meaning)}</span>` : "";
}

function bindReadingCards() {
  for (const card of document.querySelectorAll("[data-reading-article]")) {
    const article = (readingState.digest?.articles || []).find((candidate) => String(candidate?.id || "") === card.dataset.readingArticle);
    if (!article) continue;
    const articleID = String(article?.id || "");
    const syncStatus = () => {
      const read = readingState.readArticles.has(articleID);
      const opened = readingState.openedArticles.has(articleID);
      card.classList.toggle("is-read", read);
      card.classList.toggle("is-opened", opened && !read);
      const status = card.querySelector("[data-reading-status]");
      if (status) status.innerHTML = readingStatusContentHTML(articleID);
      syncReadingStopState(articleID);
    };
    for (const link of card.querySelectorAll("[data-reading-open]")) {
      link.addEventListener("click", () => {
        readingState.openedArticles.add(articleID);
        syncStatus();
      });
    }
    card.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target.closest("[data-reading-mark-read]") : null;
      if (!target) return;
      readingState.openedArticles.add(articleID);
      readingState.readArticles.add(articleID);
      syncStatus();
    });
  }
  for (const trigger of document.querySelectorAll("[data-reading-expressions-open]")) {
    trigger.addEventListener("click", () => {
      const articleID = trigger.dataset.readingExpressionArticle || "";
      const article = (readingState.digest?.articles || []).find((candidate) => String(candidate?.id || "") === articleID);
      if (article) openReadingExpressionDrawer(article, trigger);
    });
  }
}

let readingExpressionDrawerTrigger = null;

function bindReadingExpressionDrawer() {
  const drawer = view.querySelector("[data-reading-expression-drawer]");
  if (!drawer) return;
  drawer.querySelector("[data-reading-expression-close]")?.addEventListener("click", closeReadingExpressionDrawer);
  drawer.addEventListener("click", (event) => {
    if (event.target === drawer) closeReadingExpressionDrawer();
  });
  drawer.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeReadingExpressionDrawer();
      return;
    }
    if (event.key === "Tab") trapReadingExpressionDrawerFocus(drawer, event);
  });
}

function trapReadingExpressionDrawerFocus(drawer, event) {
  const focusable = [...drawer.querySelectorAll('button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')]
    .filter((element) => element instanceof HTMLElement && !element.hidden && element.getClientRects().length > 0);
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement;
  if (!focusable.includes(active)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return;
  }
  if (event.shiftKey && active === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

function openReadingExpressionDrawer(article, trigger) {
  const drawer = view.querySelector("[data-reading-expression-drawer]");
  const body = drawer?.querySelector("[data-reading-expression-drawer-body]");
  const title = drawer?.querySelector("#reading-expression-drawer-title");
  const articleTitle = drawer?.querySelector("[data-reading-expression-drawer-article]");
  const meta = drawer?.querySelector("[data-reading-expression-drawer-meta]");
  if (!drawer || !body || !title || !articleTitle || !meta) return;
  const articleID = String(article?.id || "");
  const expressions = Array.isArray(article?.expressions) ? article.expressions : [];
  const savedExpressions = readingState.savedExpressions.get(articleID) || new Set();
  readingExpressionDrawerTrigger = trigger || null;
  title.textContent = t("reading.keepExpressionsTitle");
  articleTitle.textContent = String(article?.title || "");
  meta.textContent = [String(article?.publisher || "").trim(), String(article?.difficulty || ""), t("reading.readingTime", { minutes: article?.reading_minutes || 0 }), tp("reading.usefulExpressions", expressions.length, { count: expressions.length })].filter(Boolean).join(" · ");
  body.innerHTML = readingVocabularyBodyHTML(article, savedExpressions);
  drawer.hidden = false;
  document.documentElement.classList.add("reading-expression-modal-open");
  requestAnimationFrame(() => drawer.classList.add("is-open"));
  bindReadingExpressionDrawerForm(drawer, article, savedExpressions);
  title.focus({ preventScroll: true });
}

function closeReadingExpressionDrawer() {
  const drawer = view.querySelector("[data-reading-expression-drawer]");
  if (!drawer || drawer.hidden) return;
  drawer.classList.remove("is-open");
  drawer.hidden = true;
  document.documentElement.classList.remove("reading-expression-modal-open");
  readingExpressionDrawerTrigger?.focus({ preventScroll: true });
  readingExpressionDrawerTrigger = null;
}

function bindReadingExpressionDrawerForm(drawer, article, savedExpressions) {
  const articleID = String(article?.id || "");
  const selected = new Set();
  const checkboxes = [...drawer.querySelectorAll("[data-reading-expression]")];
  const button = drawer.querySelector(".reading-save");
  const status = drawer.querySelector(".reading-selection-state");
  const sync = () => {
    const count = selected.size;
    if (button) {
      button.disabled = count === 0;
      button.textContent = count ? t("reading.addSelectedCount", { count }) : t("reading.addSelected");
    }
    if (status) status.textContent = count ? t("reading.selectedCount", { count }) : (savedExpressions.size ? t("reading.savedCount", { count: savedExpressions.size }) : t("reading.noneSelected"));
  };
  for (const checkbox of checkboxes) {
    if (checkbox.disabled) continue;
    checkbox.addEventListener("change", () => {
      const id = checkbox.dataset.readingExpression || "";
      if (checkbox.checked) selected.add(id); else selected.delete(id);
      checkbox.closest(".reading-expression")?.classList.toggle("selected", checkbox.checked);
      sync();
    });
  }
  button?.addEventListener("click", () => void withBusyButton(button, t("reading.adding"), async () => {
    const expressions = articleExpressionSelection(article.expressions || [], selected);
    if (!expressions.length) return;
    const result = await send("reading.capture", { article, expressions });
    const count = Number(result?.requested || expressions.length);
    showToast(t("reading.addedToast", { count }), "success");
    const savedIDs = new Set(expressions.map((expression) => String(expression?.id || "")));
    for (const id of savedIDs) savedExpressions.add(id);
    readingState.savedExpressions.set(articleID, savedExpressions);
    for (const checkbox of checkboxes) {
      if (!savedIDs.has(checkbox.dataset.readingExpression || "")) continue;
      checkbox.checked = true;
      checkbox.disabled = true;
      checkbox.closest(".reading-expression")?.classList.add("saved");
    }
    selected.clear();
    syncReadingExpressionSavedState(articleID, savedExpressions.size);
    sync();
  }));
}

function syncReadingExpressionSavedState(articleID, count) {
  const savedCopy = t("reading.savedInLibraryCount", { count });
  for (const launcher of document.querySelectorAll("[data-reading-expressions-open]")) {
    if (launcher.dataset.readingExpressionArticle !== articleID) continue;
    const savedState = launcher.querySelector("[data-reading-vocab-saved]");
    if (savedState) {
      savedState.textContent = savedCopy;
      savedState.classList.toggle("is-hidden", count === 0);
    }
  }
}

function readingTopicLabel(topic) {
  const value = String(topic || "").trim();
  return !value || value.toLocaleLowerCase() === "latest" ? "" : value;
}

function formatReadingDate(value) {
  const raw = String(value || "");
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T12:00:00`) : new Date();
  return getI18n().formatDate(date, { dateStyle: "long" });
}

async function renderLibrary(route = parseRoute(location.hash)) {
  const incoming = {
    query: String(route?.query || ""),
    filter: String(route?.filter || "all"),
    sort: String(route?.sort || "recent")
  };
  const incomingKey = libraryViewKey(incoming);
  if (libraryState.viewKey !== incomingKey) {
    libraryState.items = [];
    libraryState.total = 0;
    libraryState.nextCursor = "";
    libraryState.scrollY = 0;
    libraryState.restoreKey = "";
  }
  libraryState.query = incoming.query;
  libraryState.filter = incoming.filter;
  libraryState.sort = incoming.sort;
  libraryState.viewKey = incomingKey;
  const secondaryFilterActive = ["new", "due", "learning", "difficult", "mature", "archived"].includes(libraryState.filter);
  const activeFilterCopy = `<small id="library-active-filter"${secondaryFilterActive ? "" : " hidden"}>${secondaryFilterActive ? escapeText(libraryStatusLabel(libraryState.filter)) : ""}</small>`;
  view.innerHTML = `
    <header class="page-head library-head"><div><span class="eyebrow">${t("library.title")}</span><h1>${t("library.headerTitle")}</h1><p class="muted">${t("library.headerCopy")}</p></div></header>
    <section class="library-controls" aria-label="${escapeText(t("library.controlsA11y"))}">
      <div class="library-search-row">
        <div class="library-search-field"><label class="sr-only" for="library-search">${t("library.searchA11y")}</label>${iconMarkup("search", "sm")}<input id="library-search" class="search" type="search" placeholder="${escapeText(t("library.searchPlaceholder"))}" value="${escapeText(libraryState.query)}" autocomplete="off"><button id="library-search-clear" class="library-search-clear" type="button" aria-label="${escapeText(t("library.clearSearch"))}"${libraryState.query ? "" : " hidden"}>${iconMarkup("x", "sm")}</button></div>
      </div>
      <div class="library-toolbar">
        <div class="library-primary-filters" role="group" aria-label="${escapeText(t("library.primaryViewsA11y"))}">
          ${["all","favorites"].map((name) => `<button type="button" class="filter-chip${libraryState.filter === name ? " active" : ""}" data-library-filter="${name}" aria-pressed="${libraryState.filter === name}">${libraryStatusLabel(name)}</button>`).join("")}
        </div>
        <div class="library-control-actions">
          <details class="library-more-filters${secondaryFilterActive ? " active" : ""}"><summary><span>${t("library.filters")}${activeFilterCopy}</span>${iconMarkup("chevron-down", "sm")}</summary><div class="library-filter-panel"><span class="filter-label">${t("library.learningState")}</span><div class="filter-chips library-filters" role="group" aria-label="${escapeText(t("library.moreFiltersA11y"))}">${["new","due","learning","difficult","mature"].map((name) => `<button type="button" class="filter-chip${libraryState.filter === name ? " active" : ""}" data-library-filter="${name}" aria-pressed="${libraryState.filter === name}">${libraryStatusLabel(name)}</button>`).join("")}</div><button type="button" class="library-archived-link${libraryState.filter === "archived" ? " active" : ""}" data-library-filter="archived" aria-pressed="${libraryState.filter === "archived"}">${libraryStatusLabel("archived")}</button></div></details>
          <label class="library-sort-field"><span>${t("library.sortLabel")}</span><select id="library-sort" class="select-control" aria-label="${escapeText(t("library.sortA11y"))}"><option value="recent">${t("library.sortRecent")}</option><option value="alpha">${t("library.sortAlpha")}</option><option value="due">${t("library.sortDue")}</option></select></label>
        </div>
      </div>
    </section>
    <section class="library-results" aria-labelledby="library-results-title">
      <div class="library-results-head"><h2 id="library-results-title">${escapeText(libraryResultsTitle())}</h2><span id="library-total" class="library-result-meta" aria-live="polite">${t("common.loading")}</span></div>
      <div id="library-list" class="word-list library-word-list card">${librarySkeletonHTML()}</div>
      <div class="library-pagination"><button id="library-more" class="secondary" type="button" hidden>${t("library.loadMore")}</button></div>
    </section>`;
  const input = document.getElementById("library-search");
  const clearSearch = document.getElementById("library-search-clear");
  const sort = document.getElementById("library-sort");
  sort.value = libraryState.sort;
  input.addEventListener("input", () => {
    libraryState.query = input.value;
    clearSearch.hidden = !libraryState.query;
    libraryState.scrollY = 0;
    libraryState.restoreKey = "";
    libraryState.nextCursor = "";
    libraryState.viewKey = libraryViewKey(libraryState);
    syncLibraryRoute();
    clearTimeout(librarySearchTimer);
    updateLibraryResultsHeading();
    librarySearchTimer = setTimeout(() => void refreshLibraryRows(), 220);
  });
  clearSearch.addEventListener("click", () => clearLibrarySearch({ focus: true }));
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && input.value) {
      event.preventDefault();
      clearLibrarySearch({ focus: true });
    }
  });
  sort.addEventListener("change", () => {
    libraryState.sort = sort.value;
    libraryState.scrollY = 0;
    libraryState.restoreKey = "";
    libraryState.nextCursor = "";
    libraryState.viewKey = libraryViewKey(libraryState);
    syncLibraryRoute();
    void refreshLibraryRows();
  });
  document.getElementById("library-more").addEventListener("click", () => void refreshLibraryRows({ append: true }));
  for (const chip of document.querySelectorAll("[data-library-filter]")) {
    chip.addEventListener("click", () => {
      libraryState.filter = chip.dataset.libraryFilter || "all";
      libraryState.scrollY = 0;
      libraryState.restoreKey = "";
      libraryState.nextCursor = "";
      libraryState.viewKey = libraryViewKey(libraryState);
      syncLibraryRoute();
      updateLibraryResultsHeading();
      updateLibraryFilterSummary();
      for (const candidate of document.querySelectorAll("[data-library-filter]")) {
        const active = candidate === chip;
        candidate.classList.toggle("active", active);
        candidate.setAttribute("aria-pressed", String(active));
      }
      chip.closest(".library-more-filters")?.removeAttribute("open");
      void refreshLibraryRows();
    });
  }
  const restoring = libraryState.restoreKey === libraryState.viewKey && libraryState.items.length > 0;
  if (restoring) {
    const total = document.getElementById("library-total");
    const more = document.getElementById("library-more");
    if (total) total.textContent = tp("library.count", libraryState.total);
    if (more) more.hidden = !libraryState.nextCursor;
    renderRows(libraryState.items);
    libraryState.restoreKey = "";
  } else {
    await refreshLibraryRows();
  }
  if (libraryState.scrollY > 0) requestAnimationFrame(() => window.scrollTo({ top: libraryState.scrollY, behavior: "auto" }));
}

async function refreshLibraryRows({ append = false } = {}) {
  const cursor = append ? libraryState.nextCursor : "";
  if (append && !cursor) return;
  const requestEpoch = ++libraryRequestEpoch;
  const requestViewKey = libraryState.viewKey;
  const query = libraryQueryPayload(cursor);
  const total = document.getElementById("library-total");
  const more = document.getElementById("library-more");
  const list = document.getElementById("library-list");
  if (total) total.textContent = append ? t("library.loadingMore") : t("library.updating");
  if (more) more.disabled = true;
  list?.setAttribute("aria-busy", "true");
  try {
    const page = await send("library.search", { query });
    if (requestEpoch !== libraryRequestEpoch || requestViewKey !== libraryState.viewKey) return;
    libraryState.total = Number(page?.total || 0);
    libraryState.nextCursor = page?.nextCursor || "";
    libraryState.items = append ? [...libraryState.items, ...(page?.items || [])] : (page?.items || []);
    if (total) total.textContent = tp("library.count", libraryState.total);
    if (more) more.hidden = !libraryState.nextCursor;
    renderRows(libraryState.items);
  } catch (error) {
    if (requestEpoch !== libraryRequestEpoch || requestViewKey !== libraryState.viewKey) return;
    if (total) total.textContent = libraryState.items.length ? t("library.updateFailed", { count: libraryState.total }) : t("library.couldNotLoad");
    if (!libraryState.items.length && list) {
      list.innerHTML = `<section class="empty library-empty"><div class="empty-icon">Aa</div><strong>${t("library.couldNotLoad")}</strong><span class="muted">${t("library.updateError")}</span><button id="library-retry" class="secondary" type="button">${t("common.tryAgain")}</button></section>`;
      document.getElementById("library-retry")?.addEventListener("click", () => void refreshLibraryRows());
    }
    showToast(t("library.updateError"), "error");
  } finally {
    if (requestEpoch === libraryRequestEpoch) {
      if (more) more.disabled = false;
      list?.removeAttribute("aria-busy");
    }
  }
}

function libraryViewKey(state = libraryState) {
  return libraryRoute({ query: state.query, filter: state.filter, sort: state.sort });
}

function syncLibraryRoute() {
  const next = libraryViewKey();
  if (location.hash !== next) history.replaceState(history.state || {}, "", next);
}

function libraryStatusLabel(status) {
  const raw = String(status || "all").toLowerCase();
  if (raw === "new") return t("library.stateNotStudied");
  if (raw === "difficult") return t("library.stateNeedsAttention");
  if (raw === "mature") return t("library.stateLongTerm");
  return statusLabel(raw);
}

function libraryResultsTitle() {
  if (libraryState.query) return t("library.resultsFor", { query: libraryState.query });
  if (libraryState.filter === "all") return t("library.allSaved");
  if (libraryState.filter === "favorites") return t("library.favoriteWords");
  return libraryStatusLabel(libraryState.filter);
}

function updateLibraryResultsHeading() {
  const title = document.getElementById("library-results-title");
  if (title) title.textContent = libraryResultsTitle();
}

function updateLibraryFilterSummary() {
  const menu = document.querySelector(".library-more-filters");
  const label = document.getElementById("library-active-filter");
  const active = ["new", "due", "learning", "difficult", "mature", "archived"].includes(libraryState.filter);
  menu?.classList.toggle("active", active);
  if (label) {
    label.hidden = !active;
    label.textContent = active ? libraryStatusLabel(libraryState.filter) : "";
  }
}

function clearLibrarySearch({ focus = false } = {}) {
  const input = document.getElementById("library-search");
  const clear = document.getElementById("library-search-clear");
  if (!input) return;
  input.value = "";
  libraryState.query = "";
  libraryState.scrollY = 0;
  libraryState.restoreKey = "";
  libraryState.nextCursor = "";
  libraryState.viewKey = libraryViewKey(libraryState);
  syncLibraryRoute();
  updateLibraryResultsHeading();
  if (clear) clear.hidden = true;
  clearTimeout(librarySearchTimer);
  void refreshLibraryRows();
  if (focus) input.focus();
}

function libraryQueryPayload(cursor = "") {
  const filter = libraryState.filter;
  return {
    query: libraryState.query,
    status: filter === "archived" ? "ARCHIVED" : "ACTIVE",
    learningState: ["new","due","learning","difficult","mature"].includes(filter) ? filter.toUpperCase() : "",
    favorite: filter === "favorites",
    sort: libraryState.sort,
    limit: 50,
    offset: 0,
    cursor
  };
}

function renderRows(items) {
  const list = document.getElementById("library-list");
  if (!list) return;
  if (!items.length) {
    const empty = libraryEmptyCopy();
    list.innerHTML = `<section class="empty library-empty"><div class="empty-icon">Aa</div><h2>${escapeText(empty.title)}</h2><span class="muted">${escapeText(empty.copy)}</span>${empty.reset ? `<button id="library-clear-filters" class="secondary" type="button">${t("library.showAll")}</button>` : empty.reading ? `<a class="secondary library-empty-reading" href="#/reading">${t("library.openReading")}</a>` : ""}</section>`;
    document.getElementById("library-clear-filters")?.addEventListener("click", () => {
      libraryState.query = "";
      libraryState.filter = "all";
      libraryState.scrollY = 0;
      libraryState.restoreKey = "";
      libraryState.nextCursor = "";
      libraryState.viewKey = libraryViewKey(libraryState);
      syncLibraryRoute();
      void renderLibrary(parseRoute(location.hash));
    });
    return;
  }
  list.replaceChildren(...items.map(buildWordRow));
}

function librarySkeletonHTML() {
  return `<div class="library-skeleton" aria-hidden="true">${Array.from({ length: 6 }, () => `<span class="library-skeleton-row"><i></i><i></i><i></i></span>`).join("")}</div>`;
}

function libraryEmptyCopy() {
  if (libraryState.query) return { title: t("library.emptyNoMatches"), copy: t("library.emptyNoMatchesCopy", { query: libraryState.query }), reset: true };
  if (libraryState.filter !== "all") return { title: t("library.emptyFilterTitle", { status: libraryStatusLabel(libraryState.filter).toLowerCase() }), copy: t("library.emptyFilterCopy"), reset: true };
  return { title: t("library.emptyNoneTitle"), copy: t("library.emptyNoneCopy"), reset: false, reading: true };
}

function buildWordRow(item) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "word-row";
  const enrichment = String(item.enrichment_status || "PENDING").toLowerCase();
  const meaning = item.custom_meaning || item.primary_meaning || (enrichment.includes("failed") ? t("library.meaningUnavailable") : t("library.findingMeaning"));
  const learning = String(item.learning_state || "NEW").toLowerCase();
  const kind = String(item.part_of_speech || item.item_type || "").toLowerCase();
  const reviewContext = libraryReviewContext(item, learning);
  const enrichmentNote = enrichment === "ready" || enrichment === "partial" ? "" : `<span class="enrichment-inline${enrichment.includes("failed") ? " failed" : ""}">${escapeText(enrichment.includes("failed") ? t("library.wordDataAttention") : t("library.findingWordData"))}</span>`;
  const meta = [kind, reviewContext].filter(Boolean).map((value) => `<span>${escapeText(value)}</span>`).join("");
  button.innerHTML = `<span class="word-main"><span class="word-title-line"><span class="word-title"></span><span class="phonetic"></span>${item.favorite ? `<span class="favorite-mark" aria-label="${escapeText(t("library.favoriteA11y"))}">${iconMarkup("star", "sm")}</span>` : ""}</span><span class="word-meaning"></span>${meta || enrichmentNote ? `<span class="word-meta">${meta}${enrichmentNote}</span>` : ""}</span><span class="word-row-state"><span class="learning-state state-${escapeText(learning)}"><span class="state-dot" aria-hidden="true"></span>${escapeText(libraryStatusLabel(learning))}</span></span>`;
  button.querySelector(".word-title").textContent = item.display_text || t("word.vocabularyFallback");
  button.querySelector(".phonetic").textContent = item.phonetic || "";
  button.querySelector(".word-meaning").textContent = meaning;
  button.addEventListener("click", () => openDetail(item.id));
  return button;
}

function libraryReviewContext(item, learning) {
  if (learning === "new") return "";
  const due = item?.due_at ? Date.parse(item.due_at) : NaN;
  if (!Number.isFinite(due)) return "";
  if (due <= Date.now()) return t("library.dueNow");
  const relative = formatDueRelativeInline(item.due_at);
  return relative ? t("library.nextReview", { relative }) : "";
}

async function renderDetail(id, tab = "word") {
  const [detail, learningPreferences] = await Promise.all([
    send("vocabulary.detail", { id }),
    send("learning.preferences.get").catch(() => null)
  ]);
  const item = detail.item || {};
  const pronunciation = (item.pronunciations || []).find((x) => x.is_primary) || (item.pronunciations || [])[0];
  const phonetic = pronunciation?.phonetic || "";
  const returnTo = safeReturnRoute(history.state?.returnTo || sessionStorage.getItem("vade.detail.returnTo"));
  view.innerHTML = `
    <div class="detail-backline"><button id="detail-back" class="detail-back-button" type="button">${iconMarkup("arrow-left", "sm")}<span>${t("word.backLibrary")}</span></button></div>
    <header class="detail-top">
      <div class="detail-title"><span class="eyebrow">${escapeText(String(item.language || "").toUpperCase())} → ${escapeText(String(detail.translation_language || "").toUpperCase())}</span><h1>${escapeText(item.display_text || t("word.vocabularyFallback"))}</h1><div class="detail-sub"><span>${escapeText(phonetic)}</span><span>${escapeText(primaryPartOfSpeech(detail.meanings))}</span><button id="detail-speak" class="ghost" type="button">${iconMarkup("volume", "sm")}<span>${t("word.pronounce")}</span></button>${detail.status === "ARCHIVED" ? `<span class="badge archived">${t("word.archived")}</span>` : ""}</div></div>
      <div class="detail-header-actions"><button id="detail-favorite" class="favorite-button${detail.favorite ? " active" : ""}" type="button" aria-label="${escapeText(detail.favorite ? t("word.favoriteRemove") : t("word.favoriteAdd"))}">${iconMarkup("star")}</button><details class="detail-more"><summary aria-label="${escapeText(t("word.moreActions"))}">${iconMarkup("more-horizontal")}</summary><div class="detail-menu"><button id="archive-word" class="detail-menu-action${detail.status === "ARCHIVED" ? "" : " danger"}" type="button">${iconMarkup("archive", "sm")}<span>${detail.status === "ARCHIVED" ? t("word.restore") : t("word.archive")}</span></button></div></details></div>
    </header>
    <nav class="detail-tabs" role="tablist" aria-label="${escapeText(t("word.tabsA11y"))}">
      ${[["word",t("word.tabWord")],["learning",t("word.tabLearning")],["practice",t("word.tabPractice")]].map(([name,label]) => `<button type="button" role="tab" class="detail-tab${tab === name ? " active" : ""}" data-detail-tab="${name}" aria-selected="${tab === name}">${label}</button>`).join("")}
    </nav>
    <div id="detail-content" class="detail-content"></div>`;
  document.getElementById("detail-back").addEventListener("click", () => { location.hash = returnTo; });
  document.getElementById("detail-speak").addEventListener("click", () => speakText(item.display_text, item.language));
  const favoriteButton = document.getElementById("detail-favorite");
  favoriteButton.addEventListener("click", () => void withBusyButton(favoriteButton, "", () => updateDetailMetadata(detail, { favorite: !detail.favorite }, t("word.favoriteUpdated"))));
  const archiveButton = document.getElementById("archive-word");
  archiveButton.addEventListener("click", () => void withBusyButton(archiveButton, detail.status === "ARCHIVED" ? t("word.restoring") : t("word.archiving"), () => updateDetailMetadata(detail, { status: detail.status === "ARCHIVED" ? "ACTIVE" : "ARCHIVED" }, detail.status === "ARCHIVED" ? t("word.restored") : t("word.archivedToast"))));
  for (const button of document.querySelectorAll("[data-detail-tab]")) {
    button.addEventListener("click", () => {
      const nextTab = button.dataset.detailTab || "word";
      history.replaceState({ ...(history.state || {}), returnTo }, "", detailRoute(id, nextTab));
      for (const candidate of document.querySelectorAll("[data-detail-tab]")) {
        const active = candidate === button;
        candidate.classList.toggle("active", active);
        candidate.setAttribute("aria-selected", String(active));
      }
      renderDetailTab(detail, learningPreferences || {}, nextTab);
      document.getElementById("detail-content")?.focus({ preventScroll: true });
    });
  }
  renderDetailTab(detail, learningPreferences || {}, tab);
}

function renderDetailTab(detail, learningPreferences, tab) {
  const root = document.getElementById("detail-content");
  if (!root) return;
  root.tabIndex = -1;
  if (tab === "learning") {
    root.innerHTML = `
      <section class="card section-card learning-status-card"><div class="section-title-row"><div><span class="eyebrow">${t("word.tabLearning")}</span><h2>${t("learning.whenBack")}</h2></div><a class="primary" href="#/review">${t("study.now")}</a></div>${learningOverviewHTML(detail)}<div id="learning-cards" class="learning-card-list"></div><details class="schedule-explainer"><summary>${t("learning.howScheduling")}</summary><p>${t("learning.scheduleCopy")}</p></details></section>
      <details class="card section-card review-history-card"><summary><span><span class="eyebrow">${t("learning.history")}</span><strong>${t("learning.pastReviews")}</strong></span><span class="muted">${t("learning.optionalDetail")}</span></summary><div id="review-history" class="review-history"></div></details>`;
    renderLearningCards(detail);
    renderReviewHistory(detail);
    return;
  }
  if (tab === "practice") {
    root.innerHTML = `
      <section class="card section-card practice-only-card"><div class="section-title-row"><div><span class="eyebrow">${t("practice.eyebrow")}</span><h2>${t("practice.title")}</h2></div><span class="practice-safe">${t("practice.unscored")}</span></div><p class="muted">${t("practice.sectionCopy")}</p><div id="practice-modes" class="practice-modes"></div><div id="practice-stage" class="practice-stage muted">${t("practice.chooseMode")}</div></section>`;
    renderPractice(detail, learningPreferences);
    return;
  }

  const enrichmentStatus = String(detail.enrichment?.status || "PENDING");
  const enrichmentNeedsAttention = enrichmentStatus !== "READY" && enrichmentStatus !== "PARTIAL";
  const tags = Array.isArray(detail.tags) ? detail.tags : [];
  const memoryPreview = detail.custom_meaning || detail.personal_note || "";
  const hasMemory = Boolean(memoryPreview || tags.length);
  const memorySummary = hasMemory ? escapeText(memoryPreview || tp("word.memorySavedTags", tags.length)) : t("word.memoryEmptyCopy");
  root.innerHTML = `
    <div class="detail-word-flow">
      <section class="card section-card meaning-card"><div class="section-title-row"><div><span class="eyebrow">${t("word.meaningEyebrow")}</span><h2>${t("word.meaningTitle")}</h2></div><span id="meaning-save-state" class="inline-save-state" role="status" aria-live="polite">${t("word.meaningAutoSave")}</span></div><div id="meaning-list"></div></section>
      <section class="card section-card context-section"><div class="section-title-row"><div><span class="eyebrow">${t("word.contextEyebrow")}</span><h2>${t("word.contextTitle")}</h2></div></div><div id="context-list"></div></section>
      <details class="card memory-card"><summary><span class="memory-summary-copy"><span class="eyebrow">${t("word.memoryEyebrow")}</span><strong>${hasMemory ? t("word.memoryConnection") : t("word.memoryMakePersonal")}</strong><small>${memorySummary}</small>${tags.length ? `<span class="memory-tag-preview">${tags.slice(0, 3).map((tag) => `<span class="tag-chip">${escapeText(tag)}</span>`).join("")}</span>` : ""}</span><span class="memory-summary-action">${hasMemory ? t("word.memoryEdit") : t("word.memoryAdd")}</span></summary><div class="memory-body"><form id="memory-form" class="detail-form"><label>${t("word.personalMeaning")}<textarea id="detail-custom-meaning" rows="3" maxlength="8192" placeholder="${escapeText(t("word.personalMeaningPlaceholder"))}">${escapeText(detail.custom_meaning || "")}</textarea></label><label>${t("word.personalNote")}<textarea id="detail-personal-note" rows="4" maxlength="8192" placeholder="${escapeText(t("word.personalNotePlaceholder"))}">${escapeText(detail.personal_note || "")}</textarea></label><label>${t("word.tags")}<input id="detail-tags" type="text" maxlength="800" value="${escapeText(tags.join(", "))}" placeholder="${escapeText(t("word.tagsPlaceholder"))}"></label><div class="section-actions"><button class="primary" type="submit">${t("word.saveMemory")}</button></div></form></div></details>
      <details class="card dictionary-card"${enrichmentNeedsAttention ? " open" : ""}><summary><span class="dictionary-summary-copy"><span class="eyebrow">${t("word.dictionaryEyebrow")}</span><strong>${enrichmentNeedsAttention ? t("word.dictionaryNeedsAttention") : t("word.dictionaryInfo")}</strong><small>${t("word.dictionaryCopy")}</small></span>${enrichmentNeedsAttention ? `<span class="badge pending">${t("word.needsAttention")}</span>` : iconMarkup("chevron-down", "sm")}</summary><div class="dictionary-body"><div id="enrichment-state" class="enrichment-state"></div></div></details>
    </div>`;
  const form = document.getElementById("memory-form");
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const submit = event.currentTarget.querySelector('button[type="submit"]');
    void withBusyButton(submit, t("common.saving"), () => updateDetailMetadata(detail, { custom_meaning: document.getElementById("detail-custom-meaning").value, personal_note: document.getElementById("detail-personal-note").value, tags: parseTags(document.getElementById("detail-tags").value) }, t("word.memorySaved")));
  });
  renderMeanings(detail);
  renderContexts(detail.contexts || []);
  renderEnrichment(detail);
}

function learningOverviewHTML(detail) {
  const cards = Array.isArray(detail.learning?.cards) ? detail.learning.cards : [];
  const introduced = cards.filter((card) => card.introduced_at);
  if (!introduced.length) return `<div class="learning-overview new"><strong>${t("learning.notStudied")}</strong><span>${t("learning.notStudiedCopy")}</span></div>`;
  const now = Date.now();
  const due = introduced.filter((card) => card.due_at && Date.parse(card.due_at) <= now);
  if (due.length) return `<div class="learning-overview due"><strong>${tp("learning.dueCards", due.length)}</strong><span>${t("learning.scheduledReady")}</span></div>`;
  const next = introduced.filter((card) => card.due_at).sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at))[0];
  if (!next) return `<div class="learning-overview"><strong>${t("learning.inProgress")}</strong><span>${t("learning.nextAfterReview")}</span></div>`;
  const relative = formatDueRelativeInline(next.due_at);
  return `<div class="learning-overview"><strong>${t("learning.nextReview", { relative: escapeText(relative) })}</strong><span>${escapeText(formatReviewDate(next.due_at))}</span></div>`;
}

function renderMeanings(detail) {
  const root = document.getElementById("meaning-list");
  const meanings = Array.isArray(detail.meanings) ? detail.meanings : [];
  if (!root) return;
  if (!meanings.length) {
    root.innerHTML = `<p class="muted">${String(detail.enrichment?.status || "").startsWith("FAILED") ? t("word.noMeaningFailed") : t("word.noMeaningPending")}</p>`;
    return;
  }
  const multiple = meanings.length > 1;
  const saveState = document.getElementById("meaning-save-state");
  let saveInFlight = false;
  const persist = async () => {
    if (saveInFlight) return;
    saveInFlight = true;
    for (const input of root.querySelectorAll("input")) input.disabled = true;
    if (saveState) { saveState.textContent = t("word.savingSelection"); saveState.classList.add("saving"); }
    const saved = await saveMeaningSelection(detail.id, { rerender: false, silent: true });
    if (!saved) {
      saveInFlight = false;
      await renderDetail(detail.id, parseRoute(location.hash).tab || "word");
      return;
    }
    if (saveState) {
      saveState.textContent = t("common.saved");
      saveState.classList.remove("saving", "error");
    }
    for (const input of root.querySelectorAll("input")) input.disabled = false;
    saveInFlight = false;
  };
  root.replaceChildren(...meanings.map((meaning) => {
    const row = document.createElement("article");
    row.className = `meaning-item${multiple ? " multiple" : " single"}`;
    const copy = document.createElement("div"); copy.className = "meaning-copy";
    const head = document.createElement("div"); head.className = "meaning-copy-head";
    const title = document.createElement("strong"); title.textContent = meaning.meaning_text;
    head.append(title);
    if (meaning.is_primary) {
      const badge = document.createElement("span"); badge.className = "meaning-primary-badge"; badge.textContent = t("word.primary"); head.append(badge);
    }
    const pos = document.createElement("small");
    pos.textContent = [meaning.part_of_speech || t("word.meaningFallbackLabel"), meaning.context_recommended ? t("word.bestContext") : ""].filter(Boolean).join(" · ");
    copy.append(pos, head);
    if (meaning.definition_text) { const p = document.createElement("p"); p.textContent = meaning.definition_text; copy.append(p); }
    const synonyms = senseSynonyms(meaning);
    if (synonyms.length) {
      const synonymRow = document.createElement("div"); synonymRow.className = "meaning-synonyms";
      const synonymLabel = document.createElement("span"); synonymLabel.className = "meaning-synonyms-label"; synonymLabel.textContent = t("word.synonyms");
      synonymRow.append(synonymLabel, ...synonyms.map((synonym) => {
        const chip = document.createElement("span"); chip.className = "synonym-chip"; chip.textContent = synonym; return chip;
      }));
      copy.append(synonymRow);
    }
    if (meaning.example_sentence) { const p = document.createElement("p"); p.textContent = `“${meaning.example_sentence}”`; copy.append(p); }
    if (meaning.example_translation) { const p = document.createElement("p"); p.textContent = meaning.example_translation; copy.append(p); }

    const controls = document.createElement("div"); controls.className = "meaning-controls";
    const selected = document.createElement("label"); selected.className = "meaning-choice";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox"; checkbox.checked = Boolean(meaning.selected); checkbox.dataset.meaningId = meaning.id; checkbox.className = "meaning-selected"; checkbox.setAttribute("aria-label", t("word.includeMeaningA11y", { meaning: meaning.meaning_text }));
    const selectedText = document.createElement("span"); selectedText.textContent = meaning.selected ? t("word.included") : t("word.include");
    selected.append(checkbox, selectedText);
    controls.append(selected);

    if (multiple) {
      const primary = document.createElement("label"); primary.className = "meaning-choice";
      const radio = document.createElement("input"); radio.type = "radio"; radio.name = "primary-meaning"; radio.checked = Boolean(meaning.is_primary); radio.dataset.meaningId = meaning.id; radio.className = "primary-radio"; radio.setAttribute("aria-label", t("word.makePrimaryA11y", { meaning: meaning.meaning_text }));
      const primaryText = document.createElement("span"); primaryText.textContent = t("word.primary");
      primary.append(radio, primaryText);
      radio.addEventListener("change", () => { checkbox.checked = true; selectedText.textContent = t("word.included"); void persist(); });
      checkbox.addEventListener("change", () => {
        selectedText.textContent = checkbox.checked ? t("word.included") : t("word.include");
        if (!checkbox.checked && radio.checked) radio.checked = false;
        void persist();
      });
      controls.append(primary);
    } else {
      checkbox.addEventListener("change", () => { selectedText.textContent = checkbox.checked ? t("word.included") : t("word.include"); void persist(); });
    }
    row.append(copy, controls);
    return row;
  }));
}

function renderContexts(contexts) {
  const root = document.getElementById("context-list");
  if (!contexts.length) { root.innerHTML = `<p class="muted">${t("word.noContext")}</p>`; return; }
  root.replaceChildren(...contexts.map((context) => {
    const card = document.createElement("article"); card.className = "context-card";
    const p = document.createElement("p"); p.textContent = context.context_sentence || context.captured_text;
    const meta = document.createElement("small"); meta.textContent = [context.page_title, formatDate(context.captured_at)].filter(Boolean).join(" · ");
    card.append(p, meta); return card;
  }));
}

function renderLearningCards(detail) {
  const root = document.getElementById("learning-cards");
  if (!root) return;
  const cards = Array.isArray(detail.learning?.cards) ? detail.learning.cards : [];
  const byType = new Map(cards.map((card) => [String(card.card_type || ""), card]));
  const hasContext = (detail.contexts || []).some((context) => context.context_sentence);
  const definitions = [
    ["RECALL_MEANING", t("learning.cardMeaning"), t("learning.cardMeaningCopy"), t("learning.cardAvailable")],
    ["RECALL_TERM", t("learning.cardProductive"), t("learning.cardProductiveCopy"), t("learning.cardProductiveLocked")],
    ["CLOZE", t("learning.cardCloze"), t("learning.cardClozeCopy"), hasContext ? t("learning.cardClozeLocked") : t("learning.cardNeedsContext")]
  ];
  root.replaceChildren(...definitions.map(([type, title, copy, lockedCopy]) => {
    const card = byType.get(type);
    const row = document.createElement("article");
    row.className = `learning-card-row${card ? "" : " locked"}`;
    const body = document.createElement("span");
    body.className = "learning-card-copy";
    const strong = document.createElement("strong"); strong.textContent = title;
    const small = document.createElement("small"); small.textContent = card ? copy : lockedCopy;
    body.append(strong, small);
    const badge = document.createElement("span");
    badge.className = `badge ${card && card.introduced_at ? "ready" : "pending"}`;
    badge.textContent = card ? (card.introduced_at ? statusLabel(card.state || "LEARNING") : t("status.new")) : t("status.locked");
    row.append(body, badge);
    if (card?.introduced_at && card?.due_at) {
      const schedule = document.createElement("div");
      schedule.className = "learning-card-schedule";
      const next = document.createElement("strong");
      const relative = formatDueRelativeInline(card.due_at);
      next.textContent = Date.parse(card.due_at) <= Date.now() ? t("home.dueNow") : t("learning.nextReview", { relative });
      const absolute = document.createElement("small"); absolute.textContent = formatReviewDate(card.due_at);
      schedule.append(next, absolute);
      row.append(schedule);

      const metrics = document.createElement("div"); metrics.className = "memory-metrics";
      const interval = card.last_review_at ? formatReviewInterval({ due_at: card.due_at }, Date.parse(card.last_review_at)) : "";
      if (interval) metrics.append(memoryMetric(t("learning.metricInterval"), interval));
      if (card.stability != null && Number.isFinite(Number(card.stability))) metrics.append(memoryMetric(t("learning.metricStability"), `${Number(card.stability).toFixed(1)}d`));
      if (card.difficulty != null && Number.isFinite(Number(card.difficulty))) metrics.append(memoryMetric(t("learning.metricDifficulty"), `${Number(card.difficulty).toFixed(1)}/10`));
      metrics.append(memoryMetric(t("learning.metricReviews"), String(Number(card.repetitions || 0))));
      if (Number(card.lapses || 0) > 0) metrics.append(memoryMetric(t("learning.metricLapses"), String(card.lapses)));
      if (metrics.childElementCount) {
        const details = document.createElement("details");
        details.className = "card-metrics-details";
        const summary = document.createElement("summary"); summary.textContent = t("learning.fsrsDetails");
        details.append(summary, metrics);
        row.append(details);
      }
    }
    return row;
  }));
}

function memoryMetric(label, value) {
  const chip = document.createElement("span");
  chip.className = "memory-metric";
  const strong = document.createElement("strong"); strong.textContent = value;
  const small = document.createElement("small"); small.textContent = label;
  chip.append(strong, small);
  return chip;
}

function renderReviewHistory(detail) {
  const root = document.getElementById("review-history");
  if (!root) return;
  const cards = Array.isArray(detail.learning?.cards) ? detail.learning.cards : [];
  const cardNames = new Map([
    ["RECALL_MEANING", t("learning.historyMeaning")], ["RECALL_TERM", t("learning.historyProductive")], ["CLOZE", t("learning.historyCloze")]
  ]);
  const events = cards.flatMap((card) => (Array.isArray(card.history) ? card.history : []).map((event) => ({ ...event, card_type: card.card_type })))
    .sort((a, b) => Date.parse(b.reviewed_at || 0) - Date.parse(a.reviewed_at || 0))
    .slice(0, 10);
  if (!events.length) {
    root.innerHTML = `<p class="muted">${t("learning.historyEmpty")}</p>`;
    return;
  }
  root.replaceChildren(...events.map((event) => {
    const row = document.createElement("article"); row.className = "review-history-row";
    const dot = document.createElement("span"); dot.className = `history-rating rating-${Number(event.rating || 0)}`; dot.textContent = ratingLabel(event.rating).slice(0, 1);
    const copy = document.createElement("span"); copy.className = "review-history-copy";
    const title = document.createElement("strong"); title.textContent = `${ratingLabel(event.rating)} · ${cardNames.get(event.card_type) || t("status.review")}`;
    const when = document.createElement("small"); when.textContent = formatReviewDate(event.reviewed_at);
    copy.append(title, when);
    const next = document.createElement("span"); next.className = "review-history-next";
    const interval = event.next_due_at && event.reviewed_at ? formatReviewInterval({ due_at: event.next_due_at }, Date.parse(event.reviewed_at)) : "";
    next.textContent = interval ? t("learning.historyNext", { interval }) : statusLabel(event.next_state || "review");
    row.append(dot, copy, next);
    return row;
  }));
}

function renderEnrichment(detail) {
  const root = document.getElementById("enrichment-state");
  const status = String(detail.enrichment?.status || "PENDING");
  const ready = status === "READY" || status === "PARTIAL";
  root.innerHTML = `<strong>${escapeText(statusLabel(status))}</strong><p>${ready ? t("enrichment.readyCopy") : status.startsWith("FAILED") ? t("enrichment.failedCopy") : t("enrichment.pendingCopy")}</p>${status.startsWith("FAILED") ? `<button id="retry-enrichment" class="secondary" type="button">${t("enrichment.retry")}</button>` : ""}`;
  document.getElementById("retry-enrichment")?.addEventListener("click", async () => {
    try { await send("vocabulary.enrich", { id: detail.id }); await renderDetail(detail.id, parseRoute(location.hash).tab || "word"); showToast(t("enrichment.queued")); }
    catch (error) { showToast(error.message || String(error), "error"); }
  });
}

function renderPractice(detail, preferences) {
  const modes = document.getElementById("practice-modes");
  const stage = document.getElementById("practice-stage");
  if (!modes || !stage) return;
  stage.addEventListener("click", (event) => handlePracticeStageClick(event, detail));
  stage.addEventListener("submit", (event) => {
    if (event.target?.id === "sentence-use-form") {
      event.preventDefault();
      checkSentenceUse(detail);
    }
  });
  stage.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && event.target?.id === "typing-answer") {
      event.preventDefault();
      checkTypingPractice(detail);
    }
  });
  const item = detail.item || {};
  const meaning = primaryPracticeMeaning(detail);
  const context = (detail.contexts || []).find((entry) => entry.context_sentence)?.context_sentence || "";
  const available = [];
  if (preferences.productive_recall_enabled !== false && meaning) available.push(["productive", t("practice.modeProductive")]);
  if (item.display_text) available.push(["sentence", t("practice.modeSentence")]);
  if (preferences.cloze_practice_enabled !== false && context) available.push(["cloze", t("practice.modeCloze")]);
  if (preferences.listening_practice_enabled !== false && item.display_text) available.push(["listening", t("practice.modeListening")]);
  if (preferences.typing_practice_enabled === true && item.display_text) available.push(["typing", t("practice.modeTyping")]);
  if (!available.length) {
    modes.replaceChildren();
    stage.textContent = t("practice.noneEnabled");
    return;
  }
  modes.replaceChildren(...available.map(([mode, label]) => {
    const button = document.createElement("button");
    button.type = "button"; button.className = "secondary practice-mode"; button.dataset.practiceMode = mode; button.textContent = label;
    button.addEventListener("click", () => runPracticeMode(mode, detail));
    return button;
  }));
}

function runPracticeMode(mode, detail) {
  const stage = document.getElementById("practice-stage");
  if (!stage) return;
  const item = detail.item || {};
  const meaning = primaryPracticeMeaning(detail);
  const context = (detail.contexts || []).find((entry) => entry.context_sentence)?.context_sentence || "";
  stage.className = "practice-stage";
  if (mode === "productive") {
    stage.innerHTML = `<span class="eyebrow">${t("practice.recallEnglish")}</span><strong class="practice-prompt">${escapeText(meaning)}</strong><button id="practice-reveal" class="primary" type="button">${t("practice.revealEnglish")}</button><div id="practice-answer" class="practice-answer" hidden><strong>${escapeText(item.display_text || "")}</strong><p>${t("practice.recallSelfCheckCopy")}</p><div class="practice-self-check"><button type="button" class="secondary" data-recall-self="miss">${t("practice.recallMissed")}</button><button type="button" class="primary" data-recall-self="remembered">${t("practice.recallRemembered")}</button></div><small id="practice-signal-status" role="status" aria-live="polite"></small></div>`;
    document.getElementById("practice-reveal").addEventListener("click", () => { document.getElementById("practice-answer").hidden = false; document.getElementById("practice-reveal").disabled = true; });
    return;
  }
  if (mode === "sentence") {
    stage.innerHTML = `<span class="eyebrow">${t("practice.useWordEyebrow")}</span><strong class="practice-prompt">${escapeText(t("practice.useWordPrompt", { word: item.display_text || "" }))}</strong><p class="muted">${t("practice.useWordCopy")}</p><form id="sentence-use-form" class="sentence-use-form"><label for="sentence-use-answer">${t("practice.yourSentence")}</label><textarea id="sentence-use-answer" rows="3" autocomplete="off" spellcheck="false"></textarea><button type="submit" class="primary">${t("practice.checkUse")}</button></form><div id="sentence-use-result" class="sentence-use-result" hidden></div>`;
    return;
  }
  if (mode === "cloze") {
    const cloze = buildCloze(context, item.display_text);
    stage.innerHTML = `<span class="eyebrow">${t("practice.fillBlank")}</span><strong class="practice-prompt context-prompt">${escapeText(cloze)}</strong><button id="practice-reveal" class="primary" type="button">${t("practice.revealWord")}</button><div id="practice-answer" class="practice-answer" hidden>${escapeText(item.display_text || "")}</div>`;
    document.getElementById("practice-reveal").addEventListener("click", () => { document.getElementById("practice-answer").hidden = false; });
    return;
  }
  if (mode === "listening") {
    stage.innerHTML = `<span class="eyebrow">${t("practice.listenFirst")}</span><p class="muted">${t("practice.listenCopy")}</p><div class="practice-actions"><button id="practice-play" class="primary" type="button">${iconMarkup("volume", "sm")}<span>${t("practice.play")}</span></button><button id="practice-reveal" class="secondary" type="button">${t("practice.reveal")}</button></div><div id="practice-answer" class="practice-answer" hidden><strong>${escapeText(item.display_text || "")}</strong><span>${escapeText(meaning)}</span></div>`;
    document.getElementById("practice-play").addEventListener("click", () => speakText(item.display_text, item.language));
    document.getElementById("practice-reveal").addEventListener("click", () => { document.getElementById("practice-answer").hidden = false; });
    speakText(item.display_text, item.language);
    return;
  }
  if (mode === "typing") {
    stage.innerHTML = `<span class="eyebrow">${t("practice.typeEnglish")}</span><strong class="practice-prompt">${escapeText(meaning || t("practice.recallSaved"))}</strong><div id="typing-practice" class="typing-practice"><input id="typing-answer" type="text" autocomplete="off" spellcheck="false" placeholder="${escapeText(t("practice.typePlaceholder"))}"><button id="typing-check" class="primary" type="button">${t("practice.check")}</button></div><div id="typing-result" class="practice-answer" hidden></div>`;
  }
}

function handlePracticeStageClick(event, detail) {
  const target = event.target?.closest?.("button");
  if (!target) return;
  if (target.id === "typing-check") checkTypingPractice(detail);
  if (target.dataset.recallSelf) recordRecallSelfCheck(detail, target.dataset.recallSelf === "remembered");
  if (target.dataset.sentenceSelf) recordSentenceSelfCheck(detail, target.dataset.sentenceSelf === "clear");
}

function recordRecallSelfCheck(detail, remembered) {
  const buttons = [...document.querySelectorAll("[data-recall-self]")];
  if (!buttons.length || buttons.every((button) => button.disabled)) return;
  for (const button of buttons) button.disabled = true;
  const word = String(detail?.item?.display_text || "").trim();
  void send("practice.event.record", { event: practiceEvent({ domain: "VOCABULARY", activity: "PRODUCTIVE_RECALL_SELF_CHECK", targetKey: `recall:${word.toLocaleLowerCase()}`, correct: remembered, metadata: { vocabulary_id: String(detail?.id || "") } }) }).catch(() => {});
  const status = document.getElementById("practice-signal-status");
  if (status) status.textContent = remembered ? t("practice.recallRecordedClear") : t("practice.recallRecordedMiss");
}

function checkSentenceUse(detail) {
  const input = document.getElementById("sentence-use-answer");
  const result = document.getElementById("sentence-use-result");
  if (!input || !result) return;
  const word = String(detail?.item?.display_text || "").trim();
  const evidence = sentenceUseEvidence(input.value, word);
  result.hidden = false;
  result.className = `sentence-use-result ${evidence.containsTarget && evidence.enoughContext ? "ready" : "needs-work"}`;
  if (!evidence.containsTarget || !evidence.enoughContext) {
    result.innerHTML = `<strong>${t("practice.useNeedsWork")}</strong><ul><li class="${evidence.containsTarget ? "met" : "missing"}">${evidence.containsTarget ? "✓" : "•"} ${t("practice.useTargetCheck", { word: escapeText(word) })}</li><li class="${evidence.enoughContext ? "met" : "missing"}">${evidence.enoughContext ? "✓" : "•"} ${t("practice.useContextCheck")}</li></ul><p>${t("practice.useEditCopy")}</p>`;
    return;
  }
  result.innerHTML = `<strong>${t("practice.useEvidenceReady")}</strong><ul><li class="met">✓ ${t("practice.useTargetCheck", { word: escapeText(word) })}</li><li class="met">✓ ${t("practice.useContextCheck")}</li></ul><p>${t("practice.useSelfCheckCopy")}</p><div class="practice-self-check"><button type="button" class="secondary" data-sentence-self="retry">${t("practice.useNeedRetry")}</button><button type="button" class="primary" data-sentence-self="clear">${t("practice.useFeelsClear")}</button></div><small id="practice-signal-status" role="status" aria-live="polite"></small>`;
}

function recordSentenceSelfCheck(detail, clear) {
  const buttons = [...document.querySelectorAll("[data-sentence-self]")];
  if (!buttons.length || buttons.every((button) => button.disabled)) return;
  for (const button of buttons) button.disabled = true;
  const word = String(detail?.item?.display_text || "").trim();
  void send("practice.event.record", { event: practiceEvent({ domain: "WRITING", activity: "VOCAB_SENTENCE_SELF_CHECK", targetKey: `word:${word.toLocaleLowerCase()}`, correct: clear, metadata: { vocabulary_id: String(detail?.id || "") } }) }).catch(() => {});
  const status = document.getElementById("practice-signal-status");
  if (status) status.textContent = clear ? t("practice.useRecordedClear") : t("practice.useRecordedRetry");
}

function checkTypingPractice(detail) {
  const result = document.getElementById("typing-result");
  const input = document.getElementById("typing-answer");
  if (!result || !input) return;
  try {
    const expected = detail?.item?.display_text || "";
    const correct = checkPracticeAnswer(input.value, expected);
    result.hidden = false;
    result.classList.toggle("correct", correct);
    result.classList.toggle("incorrect", !correct);
    result.textContent = correct ? t("practice.correct", { answer: expected }) : t("practice.tryAgain", { answer: expected });
    const word = String(detail?.item?.display_text || "").trim();
    void send("practice.event.record", { event: practiceEvent({ domain: "VOCABULARY", activity: "TYPING_RECALL", targetKey: `recall:${word.toLocaleLowerCase()}`, correct, metadata: { vocabulary_id: String(detail?.id || "") } }) }).catch(() => {});
  } catch (error) {
    result.hidden = false;
    result.classList.remove("correct");
    result.classList.add("incorrect");
    result.textContent = t("practice.error", { error: error?.message || error });
  }
}

async function updateDetailMetadata(detail, patch, successMessage) {
  try {
    await send("vocabulary.update", { id: detail.id, patch: { version: detail.version, ...patch } });
    await renderDetail(detail.id, parseRoute(location.hash).tab || "word");
    showToast(successMessage, "success");
  } catch (error) {
    const message = error.message || String(error);
    if (message.includes("VOCAB_LIBRARY_CONFLICT")) {
      showToast(t("word.conflict"), "error");
      await renderDetail(detail.id, parseRoute(location.hash).tab || "word");
      return;
    }
    showToast(message, "error");
  }
}

function parseTags(value) {
  return String(value || "").split(",").map((tag) => tag.trim()).filter(Boolean);
}

async function saveMeaningSelection(id, { rerender = true, silent = false } = {}) {
  const checks = [...document.querySelectorAll(".meaning-selected")];
  const radios = [...document.querySelectorAll(".primary-radio")];
  const primary = radios.find((input) => input.checked)?.dataset.meaningId || null;
  const meanings = checks.map((input) => ({ id: input.dataset.meaningId, selected: input.checked, is_primary: input.checked && input.dataset.meaningId === primary }));
  if (!meanings.some((x) => x.selected)) {
    showToast(t("word.keepMeaning"), "error");
    return false;
  }
  if (!meanings.some((x) => x.is_primary)) {
    const first = meanings.find((x) => x.selected);
    first.is_primary = true;
    const radio = radios.find((input) => input.dataset.meaningId === first.id);
    if (radio) radio.checked = true;
  }
  try {
    await send("vocabulary.meanings.select", { id, meanings });
    if (rerender) await renderDetail(id, parseRoute(location.hash).tab || "word");
    if (!silent) showToast(t("word.meaningsSaved"), "success");
    return true;
  } catch (error) {
    showToast(error.message || String(error), "error");
    return false;
  }
}

function openDetail(id) {
  const returnTo = safeReturnRoute(location.hash, "#/library");
  if (parseRoute(returnTo).name === "library") {
    libraryState.scrollY = window.scrollY;
    libraryState.restoreKey = libraryState.viewKey || libraryViewKey(libraryState);
  }
  sessionStorage.setItem("vade.detail.returnTo", returnTo);
  history.pushState({ returnTo }, "", detailRoute(id, "word"));
  void render();
}

function renderError(error) {
  view.innerHTML = `<section class="card empty error-state"><div class="empty-icon">!</div><strong>${t("view.errorTitle")}</strong><span class="muted">${t("view.errorCopy")}</span><div class="error-actions"><button id="retry-view" class="primary" type="button">${t("common.tryAgain")}</button><a class="secondary" href="#/home">${t("common.backHome")}</a></div><details class="error-details"><summary>${t("common.technicalDetails")}</summary><code></code></details></section>`;
  view.querySelector(".error-details code").textContent = error?.message || String(error);
  document.getElementById("retry-view").addEventListener("click", () => void render());
}

async function withBusyButton(button, pendingText, action) {
  if (!button || button.disabled) return;
  const originalHTML = button.innerHTML;
  button.disabled = true;
  if (pendingText) button.textContent = pendingText;
  try {
    return await action();
  } finally {
    if (button.isConnected) {
      button.disabled = false;
      button.innerHTML = originalHTML;
    }
  }
}

function setActiveNav(name) {
  document.body.dataset.surface = name || "auth";
  for (const link of document.querySelectorAll("[data-route]")) {
    const active = link.dataset.route === name;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}

function primaryPartOfSpeech(meanings = []) {
  return meanings.find((x) => x.is_primary)?.part_of_speech || meanings.find((x) => x.selected)?.part_of_speech || meanings[0]?.part_of_speech || "";
}

function statusLabel(status) {
  const raw = String(status || "PENDING").toLowerCase();
  const directKey = `status.${raw.replaceAll("_", "-")}`;
  const direct = t(directKey);
  if (direct !== directKey) return direct;
  if (raw.startsWith("failed")) return t("status.failed");
  if (raw.startsWith("pending")) return t("status.pending");
  return raw.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatDate(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return getI18n().formatDate(date, { dateStyle: "medium", timeStyle: "short" });
}

function escapeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

function iconMarkup(name, size = "") {
  const sizeClass = size ? ` ${size}` : "";
  return `<svg class="ui-icon${sizeClass}" aria-hidden="true"><use href="icons.svg#${name}"></use></svg>`;
}

function showToast(message, kind = "") {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.className = `toast show${kind ? ` ${kind}` : ""}`;
  toastTimer = setTimeout(() => { toast.className = "toast"; }, 2600);
}

function send(type, payload = {}) {
  return sendExtensionMessage(type, payload, { onUpdateRequired: notifyExtensionUpdate });
}
