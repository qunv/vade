import { detailRoute, parseRoute, safeReturnRoute } from "./lib/router.js";
import { initializeTheme } from "./lib/theme.js";
import { initializeI18n } from "./lib/i18n.js";
import { buildCloze, checkPracticeAnswer, primaryPracticeMeaning } from "./lib/practice.js";
import { speakText } from "./lib/pronunciation.js";
import { renderProgressView, renderSettingsView } from "./lib/app-secondary-views.js";
import { formatDueRelative, formatReviewDate, formatReviewInterval, ratingLabel } from "./lib/review.js";
import { senseSynonyms } from "./lib/vocabulary-ui.js";

await initializeI18n({ onChange: () => location.reload() });
await initializeTheme();

const view = document.getElementById("view");
const toast = document.getElementById("toast");
let toastTimer = null;
let libraryState = { query: "", filter: "all", sort: "recent", total: 0, nextCursor: "", items: [], scrollY: 0 };
let librarySearchTimer = null;

window.addEventListener("hashchange", () => void render().then(() => view.focus({ preventScroll: true })));
document.getElementById("skip-to-content")?.addEventListener("click", () => view.focus());
if (!location.hash) location.hash = "#/home";
await render();

async function render() {
  const auth = await send("auth.status").catch(() => ({ authenticated: false }));
  if (!auth.authenticated) {
    await renderSignIn();
    setActiveNav("");
    return;
  }
  const route = parseRoute(location.hash);
  setActiveNav(route.name === "detail" ? "library" : route.name);
  if (route.name !== "review") renderRouteLoading(route.name);
  try {
    if (route.name === "library") return await renderLibrary();
    if (route.name === "detail") return await renderDetail(route.id, route.tab);
    if (route.name === "review") {
      location.href = chrome.runtime.getURL("review.html");
      return;
    }
    if (route.name === "progress") return await renderProgressView({ view, send });
    if (route.name === "settings") return await renderSettingsView({ view, send, showToast });
    return await renderHome();
  } catch (error) {
    renderError(error);
  }
}

function renderRouteLoading(routeName) {
  const labels = {
    home: ["Today", "Preparing your learning space"],
    library: ["Library", "Loading saved vocabulary"],
    detail: ["Vocabulary", "Loading word details"],
    progress: ["Progress", "Calculating your learning activity"],
    settings: ["Settings", "Loading your preferences"]
  };
  const [eyebrow, title] = labels[routeName] || ["Vade", "Loading"];
  view.innerHTML = `<section class="route-loading" role="status" aria-live="polite" aria-busy="true"><span class="eyebrow">${escapeText(eyebrow)}</span><h1>${escapeText(title)}</h1><div class="loading-skeleton"><span></span><span></span><span></span></div></section>`;
}

async function renderSignIn() {
  const providers = await send("auth.sso.providers").catch(() => ({}));
  const enabledProviders = ["google", "apple"].filter((provider) => providers?.[provider] === true);
  view.innerHTML = `
    <section class="card signin-card">
      <span class="eyebrow">Welcome back</span>
      <h1>Continue learning</h1>
      <p class="muted">Sign in to open your vocabulary library and study data.</p>
      <form id="app-signin" class="form">
        <label>Email<input name="email" type="email" autocomplete="username" required></label>
        <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
        <button class="primary" type="submit">Sign in</button>
      </form>
      ${enabledProviders.length ? `<div class="sso-options"><div class="auth-divider"><span>or continue with</span></div><div class="sso-buttons">${enabledProviders.map((provider) => `<button type="button" class="secondary sso-button" data-sso-provider="${provider}"><svg class="sso-brand-icon" aria-hidden="true"><use href="icons.svg#${provider}"></use></svg><span>Continue with ${provider === "google" ? "Google" : "Apple"}</span></button>`).join("")}</div></div>` : ""}
    </section>`;
  document.getElementById("app-signin").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const submit = form.querySelector('button[type="submit"]');
    await withBusyButton(submit, "Signing in…", async () => {
      try {
        await send("auth.signin", { email: data.get("email"), password: data.get("password") });
        showToast("Signed in", "success");
        await render();
      } catch (error) {
        showToast(error.message || String(error), "error");
      }
    });
  });
  for (const button of document.querySelectorAll("[data-sso-provider]")) {
    button.addEventListener("click", () => void withBusyButton(button, "Opening…", async () => {
      try {
        await send("auth.sso.signin", { provider: button.dataset.ssoProvider });
        showToast("Signed in", "success");
        await render();
      } catch (error) {
        showToast(error.message || String(error), "error");
      }
    }));
  }
}

async function renderHome() {
  const home = await send("home.get");
  const recent = Array.isArray(home?.recent) ? home.recent.slice(0, 4) : [];
  const due = Number(home?.due_count || 0);
  const newAvailable = Number(home?.new_available || 0);
  const introducedToday = Number(home?.introduced_today || 0);
  const dailyLimit = Number(home?.preferences?.new_cards_per_day || 0);
  const hasStudy = due > 0 || newAvailable > 0;
  const headline = due
    ? `${due} ${due === 1 ? "review is" : "reviews are"} ready.`
    : newAvailable
      ? `${newAvailable} new ${newAvailable === 1 ? "word is" : "words are"} ready when you are.`
      : "You're caught up for now.";
  const supporting = due
    ? "Start with what is due. Vade will introduce new words only within your daily limit."
    : newAvailable
      ? "Nothing is overdue. You can introduce a few new words or come back later."
      : "No review needs your attention right now. Keep reading and capture words worth remembering.";
  view.innerHTML = `
    <header class="today-head"><span class="eyebrow">Today</span><h1>${headline}</h1><p class="muted">${supporting}</p></header>
    <section class="card today-focus${hasStudy ? "" : " caught-up"}">
      <div class="today-focus-copy"><span class="eyebrow">Your next step</span><h2>${hasStudy ? "Study what matters now" : "Keep your momentum"}</h2><p>${hasStudy ? "One focused session handles due reviews first and then, if you choose, today's new words." : "You do not need to manage the schedule. Vade will bring learned words back when they are due."}</p></div>
      <div class="today-numbers" aria-label="Today's study availability"><span><strong>${due}</strong><small>Due now</small></span><span><strong>${newAvailable}</strong><small>New available</small></span><span><strong>${introducedToday}/${dailyLimit}</strong><small>New studied today</small></span></div>
      <div class="hero-actions">${hasStudy ? '<a class="primary" href="#/review">Study now</a>' : '<a class="primary" href="#/library">Open library</a>'}<a class="secondary" href="#/library">Find a word</a></div>
    </section>
    <section class="recent-section"><div class="page-head compact-head"><div><span class="eyebrow">Library</span><h2>Recently saved</h2></div><a class="ghost" href="#/library">See all</a></div><div id="home-recent" class="word-list compact-word-list"></div></section>`;
  const target = document.getElementById("home-recent");
  if (recent.length) target.replaceChildren(...recent.map(buildWordRow));
  else target.innerHTML = `<section class="card empty"><div class="empty-icon">Aa</div><strong>Save your first useful word</strong><span class="muted">Highlight text on a page or use the Vade popup. Saved words stay out of the study schedule until you intentionally learn them.</span></section>`;
}

async function renderLibrary() {
  const moreFilterActive = ["learning", "difficult", "mature", "archived"].includes(libraryState.filter);
  view.innerHTML = `
    <header class="page-head library-head"><div><span class="eyebrow">Library</span><h1>Find a word you saved.</h1><p class="muted">Search by word, meaning, or note. Learning state stays secondary until it helps you narrow the list.</p></div></header>
    <div class="library-toolbar card">
      <div class="search-row"><input id="library-search" class="search" type="search" placeholder="Search word, meaning or note" aria-label="Search vocabulary" value="${escapeText(libraryState.query)}"><select id="library-sort" class="select-control" aria-label="Sort library"><option value="recent">Recently saved</option><option value="alpha">A → Z</option><option value="due">Next due</option></select></div>
      <div class="library-filter-group"><span class="filter-label">Quick filters</span><div class="filter-chips library-filters" role="group" aria-label="Quick library filters">
        ${["all","due","new","favorites"].map((name) => `<button type="button" class="filter-chip${libraryState.filter === name ? " active" : ""}" data-library-filter="${name}">${statusLabel(name)}</button>`).join("")}
      </div></div>
      <details class="library-more-filters"${moreFilterActive ? " open" : ""}><summary>More filters</summary><div class="filter-chips library-filters" role="group" aria-label="More library filters">${["learning","difficult","mature","archived"].map((name) => `<button type="button" class="filter-chip${libraryState.filter === name ? " active" : ""}" data-library-filter="${name}">${statusLabel(name)}</button>`).join("")}</div></details>
      <div class="library-result-meta"><span id="library-total" aria-live="polite">Loading…</span><button id="library-more" class="secondary" type="button" hidden>Load more</button></div>
    </div>
    <div id="library-list" class="word-list"></div>`;
  const input = document.getElementById("library-search");
  const sort = document.getElementById("library-sort");
  sort.value = libraryState.sort;
  input.addEventListener("input", () => {
    libraryState.query = input.value;
    libraryState.scrollY = 0;
    clearTimeout(librarySearchTimer);
    librarySearchTimer = setTimeout(() => void refreshLibraryRows(), 220);
  });
  sort.addEventListener("change", () => { libraryState.sort = sort.value; libraryState.scrollY = 0; void refreshLibraryRows(); });
  document.getElementById("library-more").addEventListener("click", () => void refreshLibraryRows({ append: true }));
  for (const chip of document.querySelectorAll("[data-library-filter]")) {
    chip.addEventListener("click", () => {
      libraryState.filter = chip.dataset.libraryFilter || "all";
      libraryState.scrollY = 0;
      for (const candidate of document.querySelectorAll("[data-library-filter]")) candidate.classList.toggle("active", candidate === chip);
      void refreshLibraryRows();
    });
  }
  await refreshLibraryRows();
  if (libraryState.scrollY > 0) requestAnimationFrame(() => window.scrollTo({ top: libraryState.scrollY, behavior: "auto" }));
}

async function refreshLibraryRows({ append = false } = {}) {
  const cursor = append ? libraryState.nextCursor : "";
  if (append && !cursor) return;
  const query = libraryQueryPayload(cursor);
  const total = document.getElementById("library-total");
  const more = document.getElementById("library-more");
  const list = document.getElementById("library-list");
  if (total) total.textContent = append ? "Loading more…" : "Updating…";
  if (more) more.disabled = true;
  list?.setAttribute("aria-busy", "true");
  try {
    const page = await send("library.search", { query });
    libraryState.total = Number(page?.total || 0);
    libraryState.nextCursor = page?.nextCursor || "";
    libraryState.items = append ? [...libraryState.items, ...(page?.items || [])] : (page?.items || []);
    if (total) total.textContent = `${libraryState.total} ${libraryState.total === 1 ? "word" : "words"}`;
    if (more) more.hidden = !libraryState.nextCursor;
    renderRows(libraryState.items);
  } catch (error) {
    if (total) total.textContent = libraryState.items.length ? `${libraryState.total} words · update failed` : "Could not load library";
    showToast("Could not update the library. Check sync and try again.", "error");
  } finally {
    if (more) more.disabled = false;
    list?.removeAttribute("aria-busy");
  }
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
    list.innerHTML = `<section class="card empty"><div class="empty-icon">Aa</div><strong>${escapeText(empty.title)}</strong><span class="muted">${escapeText(empty.copy)}</span>${empty.reset ? '<button id="library-clear-filters" class="secondary" type="button">Show all words</button>' : ""}</section>`;
    document.getElementById("library-clear-filters")?.addEventListener("click", () => {
      libraryState.query = "";
      libraryState.filter = "all";
      libraryState.scrollY = 0;
      void renderLibrary();
    });
    return;
  }
  list.replaceChildren(...items.map(buildWordRow));
}

function libraryEmptyCopy() {
  if (libraryState.query) return { title: "No matches", copy: `Nothing matches “${libraryState.query}”. Try a shorter search or show all words.`, reset: true };
  if (libraryState.filter !== "all") return { title: `No ${statusLabel(libraryState.filter).toLowerCase()} words`, copy: "This view is empty right now. Your vocabulary is still available in All.", reset: true };
  return { title: "No saved vocabulary yet", copy: "Capture a useful word from the popup or a web page and it will appear here.", reset: false };
}

function buildWordRow(item) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "word-row";
  const enrichment = String(item.enrichment_status || "PENDING").toLowerCase();
  const meaning = item.custom_meaning || item.primary_meaning || (enrichment.includes("failed") ? "Meaning unavailable — open to retry" : "Finding Vietnamese meaning…");
  const learning = String(item.learning_state || "NEW").toLowerCase();
  const tags = Array.isArray(item.tags) ? item.tags : [];
  const enrichmentNote = enrichment === "ready" || enrichment === "partial" ? "" : `<span class="enrichment-inline${enrichment.includes("failed") ? " failed" : ""}">${escapeText(enrichment.includes("failed") ? "Word data needs attention" : "Finding word data…")}</span>`;
  button.innerHTML = `<span class="word-main"><span class="word-title-line"><span class="word-title"></span><span class="phonetic"></span>${item.favorite ? `<span class="favorite-mark" aria-label="Favorite">${iconMarkup("star", "sm")}</span>` : ""}</span><span class="word-meaning"></span><span class="word-meta"><span>${escapeText(String(item.source_language || "").toUpperCase())} → ${escapeText(String(item.translation_language || "").toUpperCase())}</span><span>${escapeText(item.part_of_speech || item.item_type || "")}</span>${tags.slice(0, 3).map((tag) => `<span class="tag-chip">${escapeText(tag)}</span>`).join("")}${enrichmentNote}</span></span><span class="badge learning-state state-${escapeText(learning)}">${escapeText(statusLabel(learning))}</span>`;
  button.querySelector(".word-title").textContent = item.display_text || "Vocabulary";
  button.querySelector(".phonetic").textContent = item.phonetic || "";
  button.querySelector(".word-meaning").textContent = meaning;
  button.addEventListener("click", () => openDetail(item.id));
  return button;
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
    <div class="detail-backline"><button id="detail-back" class="detail-back-button" type="button">${iconMarkup("arrow-left", "sm")}<span>Back to library</span></button></div>
    <header class="detail-top">
      <div class="detail-title"><span class="eyebrow">${escapeText(String(item.language || "").toUpperCase())} → ${escapeText(String(detail.translation_language || "").toUpperCase())}</span><h1>${escapeText(item.display_text || "Vocabulary")}</h1><div class="detail-sub"><span>${escapeText(phonetic)}</span><span>${escapeText(primaryPartOfSpeech(detail.meanings))}</span><button id="detail-speak" class="ghost" type="button">${iconMarkup("volume", "sm")}<span>Pronounce</span></button>${detail.status === "ARCHIVED" ? '<span class="badge archived">Archived</span>' : ""}</div></div>
      <div class="detail-header-actions"><button id="detail-favorite" class="favorite-button${detail.favorite ? " active" : ""}" type="button" aria-label="${detail.favorite ? "Remove favorite" : "Add favorite"}">${iconMarkup("star")}</button><details class="detail-more"><summary aria-label="More word actions">${iconMarkup("more-horizontal")}</summary><div class="detail-menu"><button id="archive-word" class="detail-menu-action${detail.status === "ARCHIVED" ? "" : " danger"}" type="button">${iconMarkup("archive", "sm")}<span>${detail.status === "ARCHIVED" ? "Restore word" : "Archive word"}</span></button></div></details></div>
    </header>
    <nav class="detail-tabs" role="tablist" aria-label="Word details">
      ${[["word","Word"],["learning","Learning"],["practice","Practice"]].map(([name,label]) => `<button type="button" role="tab" class="detail-tab${tab === name ? " active" : ""}" data-detail-tab="${name}" aria-selected="${tab === name}">${label}</button>`).join("")}
    </nav>
    <div id="detail-content" class="detail-content"></div>`;
  document.getElementById("detail-back").addEventListener("click", () => { location.hash = returnTo; });
  document.getElementById("detail-speak").addEventListener("click", () => speakText(item.display_text, item.language));
  const favoriteButton = document.getElementById("detail-favorite");
  favoriteButton.addEventListener("click", () => void withBusyButton(favoriteButton, "", () => updateDetailMetadata(detail, { favorite: !detail.favorite }, "Favorite updated")));
  const archiveButton = document.getElementById("archive-word");
  archiveButton.addEventListener("click", () => void withBusyButton(archiveButton, detail.status === "ARCHIVED" ? "Restoring…" : "Archiving…", () => updateDetailMetadata(detail, { status: detail.status === "ARCHIVED" ? "ACTIVE" : "ARCHIVED" }, detail.status === "ARCHIVED" ? "Word restored" : "Word archived")));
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
      <section class="card section-card learning-status-card"><div class="section-title-row"><div><span class="eyebrow">Learning</span><h2>When will this come back?</h2></div><a class="primary" href="#/review">Study now</a></div>${learningOverviewHTML(detail)}<div id="learning-cards" class="learning-card-list"></div><details class="schedule-explainer"><summary>How scheduling works</summary><p>Vade schedules learned cards for you. The next-review time is the important part; reminders can arrive later when quiet hours apply.</p></details></section>
      <details class="card section-card review-history-card"><summary><span><span class="eyebrow">History</span><strong>Past scored reviews</strong></span><span class="muted">Optional detail</span></summary><div id="review-history" class="review-history"></div></details>`;
    renderLearningCards(detail);
    renderReviewHistory(detail);
    return;
  }
  if (tab === "practice") {
    root.innerHTML = `
      <section class="card section-card practice-only-card"><div class="section-title-row"><div><span class="eyebrow">Practice</span><h2>Practise without changing the schedule.</h2></div><span class="practice-safe">Unscored</span></div><p class="muted">Choose an exercise for this word. These activities reinforce memory but do not update FSRS or move the next review.</p><div id="practice-modes" class="practice-modes"></div><div id="practice-stage" class="practice-stage muted">Choose a practice mode.</div></section>`;
    renderPractice(detail, learningPreferences);
    return;
  }

  const enrichmentStatus = String(detail.enrichment?.status || "PENDING");
  const enrichmentNeedsAttention = enrichmentStatus !== "READY" && enrichmentStatus !== "PARTIAL";
  const tags = Array.isArray(detail.tags) ? detail.tags : [];
  const memoryPreview = detail.custom_meaning || detail.personal_note || "";
  const hasMemory = Boolean(memoryPreview || tags.length);
  root.innerHTML = `
    <div class="detail-word-flow">
      <section class="card section-card meaning-card"><div class="section-title-row"><div><span class="eyebrow">Meaning</span><h2>What this word means</h2></div><span id="meaning-save-state" class="inline-save-state" role="status" aria-live="polite">Selections save automatically</span></div><div id="meaning-list"></div></section>
      <section class="card section-card context-section"><div class="section-title-row"><div><span class="eyebrow">Context</span><h2>Where you found it</h2></div></div><div id="context-list"></div></section>
      <details class="card memory-card"><summary><span class="memory-summary-copy"><span class="eyebrow">Your memory</span><strong>${hasMemory ? "Your personal connection" : "Make it personal"}</strong><small>${hasMemory ? escapeText(memoryPreview || `${tags.length} saved ${tags.length === 1 ? "tag" : "tags"}`) : "Add a personal meaning, note, or tags when they help this word stick."}</small>${tags.length ? `<span class="memory-tag-preview">${tags.slice(0, 3).map((tag) => `<span class="tag-chip">${escapeText(tag)}</span>`).join("")}</span>` : ""}</span><span class="memory-summary-action">${hasMemory ? "Edit memory" : "Add memory"}</span></summary><div class="memory-body"><form id="memory-form" class="detail-form"><label>Personal meaning<textarea id="detail-custom-meaning" rows="3" maxlength="8192" placeholder="Your own way to remember this meaning">${escapeText(detail.custom_meaning || "")}</textarea></label><label>Personal note<textarea id="detail-personal-note" rows="4" maxlength="8192" placeholder="Memory hook, nuance or reminder">${escapeText(detail.personal_note || "")}</textarea></label><label>Tags<input id="detail-tags" type="text" maxlength="800" value="${escapeText(tags.join(", "))}" placeholder="IELTS, News, Work"></label><div class="section-actions"><button class="primary" type="submit">Save memory</button></div></form></div></details>
      <details class="card dictionary-card"${enrichmentNeedsAttention ? " open" : ""}><summary><span class="dictionary-summary-copy"><span class="eyebrow">Dictionary</span><strong>${enrichmentNeedsAttention ? "Dictionary data needs attention" : "Dictionary information"}</strong><small>Part of speech, pronunciation, examples and lexical data.</small></span>${enrichmentNeedsAttention ? `<span class="badge pending">Needs attention</span>` : iconMarkup("chevron-down", "sm")}</summary><div class="dictionary-body"><div id="enrichment-state" class="enrichment-state"></div></div></details>
    </div>`;
  const form = document.getElementById("memory-form");
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const submit = event.currentTarget.querySelector('button[type="submit"]');
    void withBusyButton(submit, "Saving…", () => updateDetailMetadata(detail, { custom_meaning: document.getElementById("detail-custom-meaning").value, personal_note: document.getElementById("detail-personal-note").value, tags: parseTags(document.getElementById("detail-tags").value) }, "Memory saved"));
  });
  renderMeanings(detail);
  renderContexts(detail.contexts || []);
  renderEnrichment(detail);
}

function learningOverviewHTML(detail) {
  const cards = Array.isArray(detail.learning?.cards) ? detail.learning.cards : [];
  const introduced = cards.filter((card) => card.introduced_at);
  if (!introduced.length) return `<div class="learning-overview new"><strong>Not studied yet</strong><span>Start a study session when you want this word to enter FSRS scheduling.</span></div>`;
  const now = Date.now();
  const due = introduced.filter((card) => card.due_at && Date.parse(card.due_at) <= now);
  if (due.length) return `<div class="learning-overview due"><strong>${due.length} ${due.length === 1 ? "card is" : "cards are"} due now</strong><span>Your scheduled review is ready.</span></div>`;
  const next = introduced.filter((card) => card.due_at).sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at))[0];
  if (!next) return `<div class="learning-overview"><strong>Learning in progress</strong><span>Vade will show the next review time after the next scored review.</span></div>`;
  const relative = formatDueRelative(next.due_at);
  return `<div class="learning-overview"><strong>Next review ${escapeText(relative.replace(/^In /, "in "))}</strong><span>${escapeText(formatReviewDate(next.due_at))}</span></div>`;
}

function renderMeanings(detail) {
  const root = document.getElementById("meaning-list");
  const meanings = Array.isArray(detail.meanings) ? detail.meanings : [];
  if (!root) return;
  if (!meanings.length) {
    root.innerHTML = `<p class="muted">${String(detail.enrichment?.status || "").startsWith("FAILED") ? "No automatic meaning is available yet. Open Dictionary information below to retry." : "Finding a useful meaning in the background…"}</p>`;
    return;
  }
  const multiple = meanings.length > 1;
  const saveState = document.getElementById("meaning-save-state");
  let saveInFlight = false;
  const persist = async () => {
    if (saveInFlight) return;
    saveInFlight = true;
    for (const input of root.querySelectorAll("input")) input.disabled = true;
    if (saveState) { saveState.textContent = "Saving selection…"; saveState.classList.add("saving"); }
    const saved = await saveMeaningSelection(detail.id, { rerender: false, silent: true });
    if (!saved) {
      saveInFlight = false;
      await renderDetail(detail.id, parseRoute(location.hash).tab || "word");
      return;
    }
    if (saveState) {
      saveState.textContent = "Saved";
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
      const badge = document.createElement("span"); badge.className = "meaning-primary-badge"; badge.textContent = "Primary"; head.append(badge);
    }
    const pos = document.createElement("small");
    pos.textContent = [meaning.part_of_speech || "meaning", meaning.context_recommended ? "Best match for your context" : ""].filter(Boolean).join(" · ");
    copy.append(pos, head);
    if (meaning.definition_text) { const p = document.createElement("p"); p.textContent = meaning.definition_text; copy.append(p); }
    const synonyms = senseSynonyms(meaning);
    if (synonyms.length) {
      const synonymRow = document.createElement("div"); synonymRow.className = "meaning-synonyms";
      const synonymLabel = document.createElement("span"); synonymLabel.className = "meaning-synonyms-label"; synonymLabel.textContent = "Synonyms";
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
    checkbox.type = "checkbox"; checkbox.checked = Boolean(meaning.selected); checkbox.dataset.meaningId = meaning.id; checkbox.className = "meaning-selected"; checkbox.setAttribute("aria-label", `Include meaning: ${meaning.meaning_text}`);
    const selectedText = document.createElement("span"); selectedText.textContent = meaning.selected ? "Included" : "Include";
    selected.append(checkbox, selectedText);
    controls.append(selected);

    if (multiple) {
      const primary = document.createElement("label"); primary.className = "meaning-choice";
      const radio = document.createElement("input"); radio.type = "radio"; radio.name = "primary-meaning"; radio.checked = Boolean(meaning.is_primary); radio.dataset.meaningId = meaning.id; radio.className = "primary-radio"; radio.setAttribute("aria-label", `Make primary meaning: ${meaning.meaning_text}`);
      const primaryText = document.createElement("span"); primaryText.textContent = "Primary";
      primary.append(radio, primaryText);
      radio.addEventListener("change", () => { checkbox.checked = true; selectedText.textContent = "Included"; void persist(); });
      checkbox.addEventListener("change", () => {
        selectedText.textContent = checkbox.checked ? "Included" : "Include";
        if (!checkbox.checked && radio.checked) radio.checked = false;
        void persist();
      });
      controls.append(primary);
    } else {
      checkbox.addEventListener("change", () => { selectedText.textContent = checkbox.checked ? "Included" : "Include"; void persist(); });
    }
    row.append(copy, controls);
    return row;
  }));
}

function renderContexts(contexts) {
  const root = document.getElementById("context-list");
  if (!contexts.length) { root.innerHTML = `<p class="muted">No source context was captured.</p>`; return; }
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
    ["RECALL_MEANING", "Meaning recall", "English term → Vietnamese meaning", "Available from capture"],
    ["RECALL_TERM", "Productive recall", "Vietnamese meaning → English term", "Unlocks after recognition is stable"],
    ["CLOZE", "Context cloze", "Source sentence → missing English term", hasContext ? "Unlocks at stronger mastery" : "Needs a saved context"]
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
    badge.textContent = card ? (card.introduced_at ? statusLabel(card.state || "Learning") : "New") : "Locked";
    row.append(body, badge);
    if (card?.introduced_at && card?.due_at) {
      const schedule = document.createElement("div");
      schedule.className = "learning-card-schedule";
      const next = document.createElement("strong");
      const relative = formatDueRelative(card.due_at);
      next.textContent = relative === "Due now" ? "Due now" : `Next review ${relative.replace(/^In /, "in ")}`;
      const absolute = document.createElement("small"); absolute.textContent = formatReviewDate(card.due_at);
      schedule.append(next, absolute);
      row.append(schedule);

      const metrics = document.createElement("div"); metrics.className = "memory-metrics";
      const interval = card.last_review_at ? formatReviewInterval({ due_at: card.due_at }, Date.parse(card.last_review_at)) : "";
      if (interval) metrics.append(memoryMetric("Interval", interval));
      if (card.stability != null && Number.isFinite(Number(card.stability))) metrics.append(memoryMetric("Stability", `${Number(card.stability).toFixed(1)}d`));
      if (card.difficulty != null && Number.isFinite(Number(card.difficulty))) metrics.append(memoryMetric("Difficulty", `${Number(card.difficulty).toFixed(1)}/10`));
      metrics.append(memoryMetric("Reviews", String(Number(card.repetitions || 0))));
      if (Number(card.lapses || 0) > 0) metrics.append(memoryMetric("Lapses", String(card.lapses)));
      if (metrics.childElementCount) {
        const details = document.createElement("details");
        details.className = "card-metrics-details";
        const summary = document.createElement("summary"); summary.textContent = "FSRS details";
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
    ["RECALL_MEANING", "Meaning"], ["RECALL_TERM", "Productive"], ["CLOZE", "Cloze"]
  ]);
  const events = cards.flatMap((card) => (Array.isArray(card.history) ? card.history : []).map((event) => ({ ...event, card_type: card.card_type })))
    .sort((a, b) => Date.parse(b.reviewed_at || 0) - Date.parse(a.reviewed_at || 0))
    .slice(0, 10);
  if (!events.length) {
    root.innerHTML = '<p class="muted">Your scored review history will appear here after the first FSRS review.</p>';
    return;
  }
  root.replaceChildren(...events.map((event) => {
    const row = document.createElement("article"); row.className = "review-history-row";
    const dot = document.createElement("span"); dot.className = `history-rating rating-${Number(event.rating || 0)}`; dot.textContent = ratingLabel(event.rating).slice(0, 1);
    const copy = document.createElement("span"); copy.className = "review-history-copy";
    const title = document.createElement("strong"); title.textContent = `${ratingLabel(event.rating)} · ${cardNames.get(event.card_type) || "Review"}`;
    const when = document.createElement("small"); when.textContent = formatReviewDate(event.reviewed_at);
    copy.append(title, when);
    const next = document.createElement("span"); next.className = "review-history-next";
    const interval = event.next_due_at && event.reviewed_at ? formatReviewInterval({ due_at: event.next_due_at }, Date.parse(event.reviewed_at)) : "";
    next.textContent = interval ? `next ${interval}` : statusLabel(event.next_state || "review");
    row.append(dot, copy, next);
    return row;
  }));
}

function renderEnrichment(detail) {
  const root = document.getElementById("enrichment-state");
  const status = String(detail.enrichment?.status || "PENDING");
  const ready = status === "READY" || status === "PARTIAL";
  root.innerHTML = `<strong>${escapeText(statusLabel(status))}</strong><p>${ready ? "Vietnamese meaning and lexical data are available." : status.startsWith("FAILED") ? "Automatic lookup failed. Your saved word and contexts are safe." : "Vade is looking up translation and pronunciation in the background."}</p>${status.startsWith("FAILED") ? '<button id="retry-enrichment" class="secondary" type="button">Retry enrichment</button>' : ""}`;
  document.getElementById("retry-enrichment")?.addEventListener("click", async () => {
    try { await send("vocabulary.enrich", { id: detail.id }); await renderDetail(detail.id, parseRoute(location.hash).tab || "word"); showToast("Enrichment queued"); }
    catch (error) { showToast(error.message || String(error), "error"); }
  });
}

function renderPractice(detail, preferences) {
  const modes = document.getElementById("practice-modes");
  const stage = document.getElementById("practice-stage");
  if (!modes || !stage) return;
  stage.addEventListener("click", (event) => handlePracticeStageClick(event, detail));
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
  if (preferences.productive_recall_enabled !== false && meaning) available.push(["productive", "Meaning → English"]);
  if (preferences.cloze_practice_enabled !== false && context) available.push(["cloze", "Cloze context"]);
  if (preferences.listening_practice_enabled !== false && item.display_text) available.push(["listening", "Listening"]);
  if (preferences.typing_practice_enabled === true && item.display_text) available.push(["typing", "Typing"]);
  if (!available.length) {
    modes.replaceChildren();
    stage.textContent = "No practice mode is enabled for this word. You can change practice preferences in Settings.";
    return;
  }
  modes.replaceChildren(...available.map(([mode, label]) => {
    const button = document.createElement("button");
    button.type = "button"; button.className = "secondary practice-mode"; button.textContent = label;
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
    stage.innerHTML = `<span class="eyebrow">Recall the English term</span><strong class="practice-prompt">${escapeText(meaning)}</strong><button id="practice-reveal" class="primary" type="button">Reveal English</button><div id="practice-answer" class="practice-answer" hidden>${escapeText(item.display_text || "")}</div>`;
    document.getElementById("practice-reveal").addEventListener("click", () => { document.getElementById("practice-answer").hidden = false; });
    return;
  }
  if (mode === "cloze") {
    const cloze = buildCloze(context, item.display_text);
    stage.innerHTML = `<span class="eyebrow">Fill the blank</span><strong class="practice-prompt context-prompt">${escapeText(cloze)}</strong><button id="practice-reveal" class="primary" type="button">Reveal word</button><div id="practice-answer" class="practice-answer" hidden>${escapeText(item.display_text || "")}</div>`;
    document.getElementById("practice-reveal").addEventListener("click", () => { document.getElementById("practice-answer").hidden = false; });
    return;
  }
  if (mode === "listening") {
    stage.innerHTML = `<span class="eyebrow">Listen first</span><p class="muted">Play the pronunciation, recall the spelling and meaning, then reveal.</p><div class="practice-actions"><button id="practice-play" class="primary" type="button">${iconMarkup("volume", "sm")}<span>Play</span></button><button id="practice-reveal" class="secondary" type="button">Reveal</button></div><div id="practice-answer" class="practice-answer" hidden><strong>${escapeText(item.display_text || "")}</strong><span>${escapeText(meaning)}</span></div>`;
    document.getElementById("practice-play").addEventListener("click", () => speakText(item.display_text, item.language));
    document.getElementById("practice-reveal").addEventListener("click", () => { document.getElementById("practice-answer").hidden = false; });
    speakText(item.display_text, item.language);
    return;
  }
  if (mode === "typing") {
    stage.innerHTML = `<span class="eyebrow">Type the English term</span><strong class="practice-prompt">${escapeText(meaning || "Recall the saved word")}</strong><div id="typing-practice" class="typing-practice"><input id="typing-answer" type="text" autocomplete="off" spellcheck="false" placeholder="Type the word"><button id="typing-check" class="primary" type="button">Check</button></div><div id="typing-result" class="practice-answer" hidden></div>`;
  }
}

function handlePracticeStageClick(event, detail) {
  const target = event.target?.closest?.("button");
  if (!target) return;
  if (target.id === "typing-check") checkTypingPractice(detail);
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
    result.textContent = correct ? `Correct · ${expected}` : `Try again · answer: ${expected}`;
  } catch (error) {
    result.hidden = false;
    result.classList.remove("correct");
    result.classList.add("incorrect");
    result.textContent = `Practice error · ${error?.message || error}`;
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
      showToast("This word changed elsewhere. Reloaded the latest version.", "error");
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
    showToast("Keep at least one meaning included", "error");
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
    if (!silent) showToast("Meanings saved", "success");
    return true;
  } catch (error) {
    showToast(error.message || String(error), "error");
    return false;
  }
}

function openDetail(id) {
  const returnTo = safeReturnRoute(location.hash, "#/library");
  if (returnTo === "#/library") libraryState.scrollY = window.scrollY;
  sessionStorage.setItem("vade.detail.returnTo", returnTo);
  history.pushState({ returnTo }, "", detailRoute(id, "word"));
  void render();
}

function renderError(error) {
  view.innerHTML = `<section class="card empty error-state"><div class="empty-icon">!</div><strong>Could not load this view</strong><span class="muted">Your data is still safe. Try loading this screen again.</span><div class="error-actions"><button id="retry-view" class="primary" type="button">Try again</button><a class="secondary" href="#/home">Back home</a></div><details class="error-details"><summary>Technical details</summary><code></code></details></section>`;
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
  for (const link of document.querySelectorAll("[data-route]")) link.classList.toggle("active", link.dataset.route === name);
}

function primaryPartOfSpeech(meanings = []) {
  return meanings.find((x) => x.is_primary)?.part_of_speech || meanings.find((x) => x.selected)?.part_of_speech || meanings[0]?.part_of_speech || "";
}

function statusLabel(status) {
  return String(status || "PENDING").toLowerCase().replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatDate(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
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
  return new Promise((resolve, reject) => chrome.runtime.sendMessage({ type, ...payload }, (response) => {
    if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
    if (!response?.ok) return reject(new Error(response?.error || "Extension request failed"));
    resolve(response.data);
  }));
}
