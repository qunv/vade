import { parseRoute, safeReturnRoute } from "./lib/router.js";
import { buildCloze, checkPracticeAnswer, primaryPracticeMeaning } from "./lib/practice.js";
import { speakText } from "./lib/pronunciation.js";

const view = document.getElementById("view");
const toast = document.getElementById("toast");
let toastTimer = null;
let libraryState = { query: "", filter: "all", sort: "recent", total: 0 };
let librarySearchTimer = null;

window.addEventListener("hashchange", () => void render());
if (!location.hash) location.hash = "#/home";
await render();

async function render() {
  const auth = await send("auth.status").catch(() => ({ authenticated: false }));
  if (!auth.authenticated) {
    renderSignIn();
    setActiveNav("");
    return;
  }
  const route = parseRoute(location.hash);
  setActiveNav(route.name === "detail" ? "library" : route.name);
  try {
    if (route.name === "library") return await renderLibrary();
    if (route.name === "detail") return await renderDetail(route.id);
    if (route.name === "review") {
      location.href = chrome.runtime.getURL("review.html");
      return;
    }
    if (route.name === "progress") return await renderProgress();
    if (route.name === "settings") return await renderSettings();
    return await renderHome();
  } catch (error) {
    renderError(error);
  }
}

function renderSignIn() {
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
    </section>`;
  document.getElementById("app-signin").addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      await send("auth.signin", { email: data.get("email"), password: data.get("password") });
      showToast("Signed in", "success");
      await render();
    } catch (error) {
      showToast(error.message || String(error), "error");
    }
  });
}

async function renderHome() {
  const home = await send("home.get");
  const recent = Array.isArray(home?.recent) ? home.recent : [];
  const due = Number(home?.due_count || 0);
  const newAvailable = Number(home?.new_available || 0);
  view.innerHTML = `
    <header class="page-head"><div><span class="eyebrow">Today</span><h1>Your learning space</h1><p class="muted">Capture freely. Learn a small number of new words, then let FSRS bring them back at the right time.</p></div></header>
    <div class="home-grid">
      <section class="card hero"><span class="eyebrow">Study queue</span><h2>${due} reviews due · ${newAvailable} new available</h2><p class="muted">Saved words stay in your Inbox until you explicitly study them. New words never trigger due notifications by themselves.</p><div class="hero-actions"><a class="primary" href="#/review">${due || newAvailable ? "Start study" : "Check study queue"}</a><a class="secondary" href="#/library">Open Library</a></div></section>
      <section class="card stat-card"><span class="eyebrow">Daily new words</span><span class="stat-number">${home?.introduced_today || 0}/${home?.preferences?.new_cards_per_day || 0}</span><p class="muted">introduced today · timezone ${escapeText(home?.timezone || "UTC")}</p></section>
    </div>
    <section style="margin-top:18px"><div class="page-head"><div><span class="eyebrow">Recent</span><h2>Recently saved</h2></div></div><div id="home-recent" class="word-list"></div></section>`;
  const target = document.getElementById("home-recent");
  if (recent.length) target.replaceChildren(...recent.map(buildWordRow));
  else target.innerHTML = `<section class="card empty"><div class="empty-icon">Aa</div><strong>No saved vocabulary yet</strong><span class="muted">Use the popup or browser selection menu to capture a useful word.</span></section>`;
}

async function renderLibrary() {
  view.innerHTML = `
    <header class="page-head"><div><span class="eyebrow">Library</span><h1>Saved vocabulary</h1><p class="muted">Search and organize English → Vietnamese vocabulary by learning state.</p></div><button id="library-review" class="primary">Review</button></header>
    <div class="library-toolbar">
      <div class="search-row"><input id="library-search" class="search" type="search" placeholder="Search word, Vietnamese meaning or note" aria-label="Search vocabulary" value="${escapeText(libraryState.query)}"><select id="library-sort" class="select-control" aria-label="Sort library"><option value="recent">Recently saved</option><option value="alpha">A → Z</option><option value="due">Next due</option></select></div>
      <div class="filter-chips library-filters" role="group" aria-label="Filter library">
        ${["all","new","due","learning","difficult","mature","favorites","archived"].map((name) => `<button type="button" class="filter-chip${libraryState.filter === name ? " active" : ""}" data-library-filter="${name}">${statusLabel(name)}</button>`).join("")}
      </div>
      <div class="library-result-meta"><span id="library-total">Loading…</span></div>
    </div>
    <div id="library-list" class="word-list"></div>`;
  document.getElementById("library-review").addEventListener("click", () => { location.hash = "#/review"; });
  const input = document.getElementById("library-search");
  const sort = document.getElementById("library-sort");
  sort.value = libraryState.sort;
  input.addEventListener("input", () => {
    libraryState.query = input.value;
    clearTimeout(librarySearchTimer);
    librarySearchTimer = setTimeout(() => void refreshLibraryRows(), 220);
  });
  sort.addEventListener("change", () => { libraryState.sort = sort.value; void refreshLibraryRows(); });
  for (const chip of document.querySelectorAll("[data-library-filter]")) {
    chip.addEventListener("click", () => {
      libraryState.filter = chip.dataset.libraryFilter || "all";
      for (const candidate of document.querySelectorAll("[data-library-filter]")) candidate.classList.toggle("active", candidate === chip);
      void refreshLibraryRows();
    });
  }
  await refreshLibraryRows();
}

async function refreshLibraryRows() {
  const query = libraryQueryPayload();
  const page = await send("library.search", { query });
  libraryState.total = Number(page?.total || 0);
  const total = document.getElementById("library-total");
  if (total) total.textContent = `${libraryState.total} ${libraryState.total === 1 ? "word" : "words"}`;
  renderRows(page?.items || []);
}

function libraryQueryPayload() {
  const filter = libraryState.filter;
  return {
    query: libraryState.query,
    status: filter === "archived" ? "ARCHIVED" : "ACTIVE",
    learningState: ["new","due","learning","difficult","mature"].includes(filter) ? filter.toUpperCase() : "",
    favorite: filter === "favorites",
    sort: libraryState.sort,
    limit: 100,
    offset: 0
  };
}

function renderRows(items) {
  const list = document.getElementById("library-list");
  if (!list) return;
  if (!items.length) {
    list.innerHTML = `<section class="card empty"><div class="empty-icon">Aa</div><strong>No vocabulary found</strong><span class="muted">Save a word from the popup or clear your search.</span></section>`;
    return;
  }
  list.replaceChildren(...items.map(buildWordRow));
}

function buildWordRow(item) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "word-row";
  const status = String(item.enrichment_status || "PENDING").toLowerCase();
  const meaning = item.custom_meaning || item.primary_meaning || (status.includes("failed") ? "Meaning unavailable — open to retry" : "Finding Vietnamese meaning…");
  const learning = item.learning_state || "NEW";
  const tags = Array.isArray(item.tags) ? item.tags : [];
  button.innerHTML = `<span class="word-main"><span class="word-title-line"><span class="word-title"></span><span class="phonetic"></span><span class="favorite-mark" aria-label="Favorite">${item.favorite ? "★" : ""}</span></span><span class="word-meaning"></span><span class="word-meta"><span>${escapeText(String(item.source_language || "").toUpperCase())} → ${escapeText(String(item.translation_language || "").toUpperCase())}</span><span>${escapeText(item.part_of_speech || item.item_type || "")}</span><span>${escapeText(statusLabel(learning))}</span>${tags.slice(0, 3).map((tag) => `<span class="tag-chip">${escapeText(tag)}</span>`).join("")}</span></span><span class="badge ${status === "ready" || status === "partial" ? "ready" : "pending"}">${escapeText(statusLabel(item.enrichment_status))}</span>`;
  button.querySelector(".word-title").textContent = item.display_text || "Vocabulary";
  button.querySelector(".phonetic").textContent = item.phonetic || "";
  button.querySelector(".word-meaning").textContent = meaning;
  button.addEventListener("click", () => openDetail(item.id));
  return button;
}

async function renderDetail(id) {
  const [detail, learningPreferences] = await Promise.all([
    send("vocabulary.detail", { id }),
    send("learning.preferences.get").catch(() => null)
  ]);
  const item = detail.item || {};
  const pronunciation = (item.pronunciations || []).find((x) => x.is_primary) || (item.pronunciations || [])[0];
  const phonetic = pronunciation?.phonetic || "";
  const returnTo = safeReturnRoute(history.state?.returnTo || sessionStorage.getItem("vade.detail.returnTo"));
  view.innerHTML = `
    <div class="detail-top"><button id="detail-back" class="icon-button back" aria-label="Back">←</button><div class="detail-title"><span class="eyebrow">${escapeText(String(item.language || "").toUpperCase())} → ${escapeText(String(detail.translation_language || "").toUpperCase())}</span><div class="detail-heading-row"><h1>${escapeText(item.display_text || "Vocabulary")}</h1><button id="detail-favorite" class="favorite-button${detail.favorite ? " active" : ""}" type="button" aria-label="${detail.favorite ? "Remove favorite" : "Add favorite"}">${detail.favorite ? "★" : "☆"}</button></div><div class="detail-sub"><span>${escapeText(phonetic)}</span><span>${escapeText(primaryPartOfSpeech(detail.meanings))}</span><button id="detail-speak" class="ghost" type="button">🔊 Pronounce</button>${detail.status === "ARCHIVED" ? '<span class="badge archived">Archived</span>' : ""}</div></div></div>
    <div class="detail-grid">
      <div class="stack">
        <section class="card section-card"><h2>Meanings</h2><div id="meaning-list"></div><div class="section-actions"><button id="save-meanings" class="primary" type="button">Save selected meanings</button></div></section>
        <section class="card section-card"><h2>Your contexts</h2><div id="context-list"></div></section>
        <section class="card section-card"><div class="section-title-row"><div><span class="eyebrow">Unscored</span><h2>Practice this word</h2></div><span class="practice-safe">Does not change FSRS</span></div><div id="practice-modes" class="practice-modes"></div><div id="practice-stage" class="practice-stage muted">Choose a practice mode.</div></section>
      </div>
      <div class="stack">
        <section class="card section-card"><h2>Lexical enrichment</h2><div id="enrichment-state" class="enrichment-state"></div></section>
        <section class="card section-card"><h2>Your memory</h2><form id="memory-form" class="detail-form"><label>Personal meaning<textarea id="detail-custom-meaning" rows="3" maxlength="8192" placeholder="Your own way to remember this meaning">${escapeText(detail.custom_meaning || "")}</textarea></label><label>Personal note<textarea id="detail-personal-note" rows="4" maxlength="8192" placeholder="Memory hook, nuance or reminder">${escapeText(detail.personal_note || "")}</textarea></label><label>Tags<input id="detail-tags" type="text" maxlength="800" value="${escapeText((detail.tags || []).join(", "))}" placeholder="IELTS, News, Work"></label><div class="section-actions"><button id="archive-word" class="secondary" type="button">${detail.status === "ARCHIVED" ? "Restore" : "Archive"}</button><button class="primary" type="submit">Save memory</button></div></form></section>
        <section class="card section-card"><div class="section-title-row"><div><span class="eyebrow">Adaptive FSRS</span><h2>Learning cards</h2></div><a class="primary" href="#/review">Study</a></div><div id="learning-cards" class="learning-card-list"></div></section>
      </div>
    </div>`;
  document.getElementById("detail-back").addEventListener("click", () => { location.hash = returnTo; });
  document.getElementById("detail-speak").addEventListener("click", () => speakText(item.display_text, item.language));
  document.getElementById("detail-favorite").addEventListener("click", () => void updateDetailMetadata(detail, { favorite: !detail.favorite }, "Favorite updated"));
  document.getElementById("memory-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void updateDetailMetadata(detail, { custom_meaning: document.getElementById("detail-custom-meaning").value, personal_note: document.getElementById("detail-personal-note").value, tags: parseTags(document.getElementById("detail-tags").value) }, "Memory saved");
  });
  document.getElementById("archive-word").addEventListener("click", () => void updateDetailMetadata(detail, { status: detail.status === "ARCHIVED" ? "ACTIVE" : "ARCHIVED" }, detail.status === "ARCHIVED" ? "Word restored" : "Word archived"));
  renderMeanings(detail);
  renderContexts(detail.contexts || []);
  renderEnrichment(detail);
  renderPractice(detail, learningPreferences || {});
  renderLearningCards(detail);
  document.getElementById("save-meanings").addEventListener("click", () => void saveMeaningSelection(id, detail));
}

function renderMeanings(detail) {
  const root = document.getElementById("meaning-list");
  const meanings = detail.meanings || [];
  if (!meanings.length) {
    root.innerHTML = `<p class="muted">${String(detail.enrichment?.status || "").startsWith("FAILED") ? "No automatic meaning is available yet. Retry enrichment below." : "Finding Vietnamese meanings…"}</p>`;
    document.getElementById("save-meanings").hidden = true;
    return;
  }
  root.replaceChildren(...meanings.map((meaning) => {
    const row = document.createElement("label");
    row.className = "meaning-item";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox"; checkbox.checked = Boolean(meaning.selected); checkbox.dataset.meaningId = meaning.id; checkbox.className = "meaning-selected";
    const copy = document.createElement("span"); copy.className = "meaning-copy";
    const pos = document.createElement("small");
    pos.textContent = [meaning.part_of_speech || "meaning", meaning.context_recommended ? "Best for your context" : ""].filter(Boolean).join(" · ");
    const title = document.createElement("strong"); title.textContent = meaning.meaning_text;
    copy.append(pos, title);
    if (meaning.definition_text) { const p = document.createElement("p"); p.textContent = meaning.definition_text; copy.append(p); }
    if (meaning.example_sentence) { const p = document.createElement("p"); p.textContent = `“${meaning.example_sentence}”`; copy.append(p); }
    if (meaning.example_translation) { const p = document.createElement("p"); p.textContent = meaning.example_translation; copy.append(p); }
    const radio = document.createElement("input"); radio.type = "radio"; radio.name = "primary-meaning"; radio.checked = Boolean(meaning.is_primary); radio.dataset.meaningId = meaning.id; radio.className = "primary-radio"; radio.title = "Primary meaning";
    radio.addEventListener("change", () => { checkbox.checked = true; });
    row.append(checkbox, copy, radio);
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
      const due = document.createElement("small"); due.className = "learning-card-due"; due.textContent = `Next ${formatDate(card.due_at)}`; row.append(due);
    }
    return row;
  }));
}

function renderEnrichment(detail) {
  const root = document.getElementById("enrichment-state");
  const status = String(detail.enrichment?.status || "PENDING");
  const ready = status === "READY" || status === "PARTIAL";
  root.innerHTML = `<strong>${escapeText(statusLabel(status))}</strong><p>${ready ? "Vietnamese meaning and lexical data are available." : status.startsWith("FAILED") ? "Automatic lookup failed. Your saved word and contexts are safe." : "vade is looking up translation and pronunciation in the background."}</p>${status.startsWith("FAILED") ? '<button id="retry-enrichment" class="secondary" type="button">Retry enrichment</button>' : ""}`;
  document.getElementById("retry-enrichment")?.addEventListener("click", async () => {
    try { await send("vocabulary.enrich", { id: detail.id }); showToast("Enrichment queued"); await renderDetail(detail.id); }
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
    stage.innerHTML = `<span class="eyebrow">Listen first</span><p class="muted">Play the pronunciation, recall the spelling and meaning, then reveal.</p><div class="practice-actions"><button id="practice-play" class="primary" type="button">🔊 Play</button><button id="practice-reveal" class="secondary" type="button">Reveal</button></div><div id="practice-answer" class="practice-answer" hidden><strong>${escapeText(item.display_text || "")}</strong><span>${escapeText(meaning)}</span></div>`;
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
    showToast(successMessage, "success");
    await renderDetail(detail.id);
  } catch (error) {
    const message = error.message || String(error);
    if (message.includes("VOCAB_LIBRARY_CONFLICT")) {
      showToast("This word changed elsewhere. Reloaded the latest version.", "error");
      await renderDetail(detail.id);
      return;
    }
    showToast(message, "error");
  }
}

function parseTags(value) {
  return String(value || "").split(",").map((tag) => tag.trim()).filter(Boolean);
}

async function saveMeaningSelection(id) {
  const checks = [...document.querySelectorAll(".meaning-selected")];
  const primary = document.querySelector(".primary-radio:checked")?.dataset.meaningId || null;
  const meanings = checks.map((input) => ({ id: input.dataset.meaningId, selected: input.checked, is_primary: input.checked && input.dataset.meaningId === primary }));
  if (!meanings.some((x) => x.selected)) { showToast("Select at least one meaning", "error"); return; }
  if (!meanings.some((x) => x.is_primary)) { meanings.find((x) => x.selected).is_primary = true; }
  try { await send("vocabulary.meanings.select", { id, meanings }); showToast("Meanings saved"); await renderDetail(id); }
  catch (error) { showToast(error.message || String(error), "error"); }
}

function openDetail(id) {
  const returnTo = safeReturnRoute(location.hash, "#/library");
  sessionStorage.setItem("vade.detail.returnTo", returnTo);
  history.pushState({ returnTo }, "", `#/library/${encodeURIComponent(id)}`);
  void render();
}

async function renderProgress() {
  const progress = await send("progress.overview");
  const rate = Math.round(Number(progress.remembered_rate_30d || 0) * 100);
  const workload = Array.isArray(progress.workload) ? progress.workload : [];
  const max = Math.max(1, ...workload.map((day) => Number(day.count || 0)));
  view.innerHTML = `
    <header class="page-head"><div><span class="eyebrow">Progress</span><h1>Your learning, in context</h1><p class="muted">Server-calculated activity from real review history · timezone ${escapeText(progress.timezone || "UTC")}</p></div><a class="primary" href="#/review">Study now</a></header>
    <div class="progress-stats">
      ${progressStat(progress.reviews_today, "Reviews today")}${progressStat(progress.streak_days, "Day streak")}${progressStat(`${rate}%`, "Remembered · 30d")}${progressStat(progress.active_words, "Active words")}
      ${progressStat(progress.mature_words, "Mature")}${progressStat(progress.difficult_words, "Difficult")}${progressStat(progress.new_7d, "New · 7d")}${progressStat(formatMillis(progress.average_duration_ms_7d), "Avg. answer · 7d")}
    </div>
    <section class="card section-card progress-section"><div class="section-title-row"><div><span class="eyebrow">Next 7 days</span><h2>Review workload</h2></div><span class="muted">${Number(progress.due_now || 0)} due now</span></div><div class="workload-chart">${workload.map((day) => `<div class="workload-day"><div class="workload-bar-wrap"><span class="workload-bar" style="height:${Math.round((Number(day.count || 0) / max) * 100)}%"></span></div><strong>${Number(day.count || 0)}</strong><small>${escapeText(shortDay(day.date))}</small></div>`).join("")}</div></section>
    <section class="card section-card progress-section"><h2>What the numbers mean</h2><p class="muted">“Remembered” is the share of review events rated Good or Easy in the last 30 days. Mature words have a scheduled interval of at least 21 days; Difficult words have 3 or more lapses. Practice modes do not inflate these review metrics.</p></section>`;
}

async function renderSettings() {
  const [learning, reminder, local] = await Promise.all([send("learning.preferences.get"), send("reminder.preferences.get"), send("settings.get")]);
  view.innerHTML = `
    <header class="page-head"><div><span class="eyebrow">Settings</span><h1>Learning preferences</h1><p class="muted">Tune workload and practice. FSRS interval calculations remain server-authoritative.</p></div></header>
    <form id="full-settings" class="settings-grid">
      <section class="card section-card settings-section"><h2>Study workload</h2><div class="settings-fields"><label>New words per day<input name="new_cards_per_day" type="number" min="0" max="100" value="${Number(learning.new_cards_per_day || 0)}"></label><label>Review goal per day<input name="review_goal_per_day" type="number" min="1" max="500" value="${Number(learning.review_goal_per_day || 30)}"></label><label>Learning language<select name="preferred_source_language" class="select-control"><option value="en">English</option></select></label><label>Meaning language<select name="preferred_target_language" class="select-control"><option value="vi">Vietnamese</option></select></label><label>Pronunciation<select name="preferred_pronunciation_locale" class="select-control"><option value="en-US">English · US</option><option value="en-GB">English · UK</option></select></label><label>Desired retention <span class="optional-copy">advanced</span><input name="desired_retention" type="number" min="0.60" max="0.99" step="0.01" value="${Number(learning.desired_retention || 0.9).toFixed(2)}"></label></div><label class="toggle-row"><input name="auto_play_pronunciation" type="checkbox" ${learning.auto_play_pronunciation ? "checked" : ""}><span><strong>Auto-play pronunciation</strong><small>Play the word when a study card opens.</small></span></label></section>
      <section class="card section-card settings-section"><h2>Adaptive scored cards</h2><p class="muted">After a recognition card becomes stable, vade can unlock harder Recall term and Context cloze cards. They start as New, have independent FSRS schedules, consume the daily new-card quota, and never notify before you study them.</p>${practiceToggle("adaptive_cards_enabled","Unlock harder cards automatically","Use mastery evidence to add scored productive recall and cloze cards",learning.adaptive_cards_enabled !== false)}</section>
      <section class="card section-card settings-section"><h2>Unscored practice</h2><p class="muted">These exercises reinforce memory but never update FSRS scheduling.</p>${practiceToggle("productive_recall_enabled","Productive recall","Vietnamese meaning → English term",learning.productive_recall_enabled)}${practiceToggle("cloze_practice_enabled","Cloze context","Recall the missing term inside your source sentence",learning.cloze_practice_enabled)}${practiceToggle("listening_practice_enabled","Listening","Hear pronunciation before revealing the spelling",learning.listening_practice_enabled)}${practiceToggle("typing_practice_enabled","Typing","Type the exact English term and check locally",learning.typing_practice_enabled)}</section>
      <section class="card section-card settings-section"><h2>Review reminders</h2><label class="toggle-row"><input name="reminder_enabled" type="checkbox" ${reminder.enabled ? "checked" : ""}><span><strong>Due review notifications</strong><small>New Inbox words never generate reminders.</small></span></label><div class="settings-fields"><label>Timezone<input name="timezone" type="text" value="${escapeText(reminder.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC")}"></label><label>Quiet hours start<input name="quiet_hours_start" type="time" value="${escapeText(reminder.quiet_hours_start || "")}"></label><label>Quiet hours end<input name="quiet_hours_end" type="time" value="${escapeText(reminder.quiet_hours_end || "")}"></label><label>Max notifications/day<input name="max_notifications_per_day" type="number" min="1" max="100" value="${Number(reminder.max_notifications_per_day || 12)}"></label><label>Minimum interval (min)<input name="min_interval_minutes" type="number" min="1" max="1440" value="${Number(reminder.min_interval_minutes || 30)}"></label></div></section>
      <section class="card section-card settings-section"><h2>Smart Capture</h2><p class="muted">Zero-friction capture from highlighted text. The bubble checks only a browser-local saved-word index until you press Save.</p>${practiceToggle("smart_capture_enabled","Selection bubble","Show vade after highlighting text; HTTPS access is requested only when enabled",local.smartCaptureEnabled === true)}</section>
      <section class="card section-card settings-section"><h2>Capture privacy</h2><p class="muted">These browser-local controls decide what source metadata is read and placed into the capture outbox.</p>${practiceToggle("save_page_url","Save page URL","Keep the source link with web captures",local.savePageUrl !== false)}${practiceToggle("save_page_title","Save page title","Keep the source page title",local.savePageTitle !== false)}${practiceToggle("save_context","Save surrounding context","Read/store nearby text and selection offsets",local.saveContext !== false)}</section>
      <div class="settings-save"><button class="primary" type="submit">Save settings</button></div>
    </form>`;
  const form = document.getElementById("full-settings");
  form.elements.preferred_pronunciation_locale.value = learning.preferred_pronunciation_locale || "en-US";
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(form);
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
          smartCaptureEnabled: form.elements.smart_capture_enabled.checked
        }})
      ]);
      showToast("Settings saved", "success");
    } catch (error) { showToast(error.message || String(error), "error"); }
  });
}

async function ensureSmartCapturePermission(enabled) {
  if (!enabled) return;
  const granted = await chrome.permissions.request({ origins: ["https://*/*"] });
  if (!granted) throw new Error("HTTPS page access is required for the selection bubble");
}

function progressStat(value, label) { return `<section class="card progress-stat"><strong>${escapeText(value)}</strong><span>${escapeText(label)}</span></section>`; }
function practiceToggle(name, title, copy, checked) { return `<label class="toggle-row"><input name="${name}" type="checkbox" ${checked ? "checked" : ""}><span><strong>${escapeText(title)}</strong><small>${escapeText(copy)}</small></span></label>`; }
function formatMillis(value) { const ms=Number(value||0); if (!ms) return "—"; return ms<1000?`${ms}ms`:`${(ms/1000).toFixed(1)}s`; }
function shortDay(value) { const d=new Date(`${value}T00:00:00`); return Number.isFinite(d.getTime())?new Intl.DateTimeFormat(undefined,{weekday:"short"}).format(d):value; }

function renderError(error) {
  view.innerHTML = `<section class="card empty"><div class="empty-icon">!</div><strong>Could not load this view</strong><span class="muted"></span><a class="primary" href="#/home">Back home</a></section>`;
  view.querySelector(".muted").textContent = error?.message || String(error);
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
