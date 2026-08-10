import { permissionPatternForBaseUrl } from "./lib/settings.js";
import { filterVocabulary, formatSavedTime, vocabularyStatus } from "./lib/vocabulary-ui.js";

const $ = (id) => document.getElementById(id);
const settingsForm = $("settings-form");
const signinForm = $("signin-form");
const captureForm = $("capture-form");
let savedWords = [];
let savedWordsHasMore = false;
let activeWordFilter = "all";
let settingsReturnView = "save";

await initialize();

settingsForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await runUIAction(async () => {
    const apiBaseUrl = $("api-base-url").value;
    const pattern = permissionPatternForBaseUrl(apiBaseUrl);
    if (pattern.startsWith("https://")) {
      const granted = await chrome.permissions.request({ origins: [pattern] });
      if (!granted) throw new Error("API host permission was not granted");
    }
    const smartCaptureEnabled = $("smart-capture-enabled").checked;
    await ensureSmartCapturePermission(smartCaptureEnabled);
    await send("settings.save", { settings: { apiBaseUrl, sourceLanguage: $("source-language").value, translationLanguage: $("translation-language").value, savePageUrl: $("save-page-url").checked, savePageTitle: $("save-page-title").checked, saveContext: $("save-context").checked, smartCaptureEnabled } });
    showMessage("Settings saved", "success");
  });
});

signinForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const password = $("password").value;
  await runUIAction(async () => {
    await send("auth.signin", { email: $("email").value, password });
    $("password").value = "";
    await refreshAuthUI();
    await Promise.all([refreshQueueStatus(), refreshSavedWords()]);
    showMessage("Signed in and client registered", "success");
  }, () => { $("password").value = ""; });
});

$("signout").addEventListener("click", () => runUIAction(async () => {
  await send("auth.signout");
  savedWords = [];
  renderSavedWords();
  await refreshAuthUI();
  showMessage("Signed out. Tokens were cleared from session storage.", "success");
}));

$("focus-save").addEventListener("click", () => {
  showSaveView();
  $("capture-text").focus();
  $("capture-text").scrollIntoView({ behavior: "smooth", block: "center" });
});

$("back-to-save").addEventListener("click", () => {
  showSaveView();
  $("capture-text").focus();
});

$("open-words").addEventListener("click", async () => {
  showWordsView();
  await refreshSavedWords({ notifyOnError: true });
  $("words-search").focus();
});

$("open-settings").addEventListener("click", showSettingsView);

$("open-app").addEventListener("click", async () => {
  await chrome.tabs.create({ url: chrome.runtime.getURL("app.html#/library") });
  window.close();
});

$("close-settings").addEventListener("click", async () => {
  $("settings-panel").hidden = true;
  const auth = await refreshAuthUI();
  if (auth.authenticated) {
    if (settingsReturnView === "words") showWordsView();
    else showSaveView();
  }
});

$("open-review").addEventListener("click", async () => {
  await chrome.tabs.create({ url: chrome.runtime.getURL("review.html") });
  window.close();
});

$("words-search").addEventListener("input", renderSavedWords);
for (const chip of document.querySelectorAll("[data-filter]")) {
  chip.addEventListener("click", () => {
    activeWordFilter = chip.dataset.filter || "all";
    for (const item of document.querySelectorAll("[data-filter]")) item.classList.toggle("active", item === chip);
    renderSavedWords();
  });
}

captureForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await runUIAction(async () => {
    const result = await send("capture.manual", { capture: { text: $("capture-text").value, customMeaning: $("custom-meaning").value, personalNote: $("personal-note").value } });
    captureForm.reset();
    await Promise.all([refreshQueueStatus(), refreshSavedWords()]);
    showMessage(result.pending ? "Saved locally; sync is pending" : "Vocabulary saved", "success");
  });
});

$("retry-sync").addEventListener("click", () => runUIAction(async () => {
  const result = await send("outbox.flush");
  await Promise.all([refreshQueueStatus(), refreshSavedWords()]);
  const pending = result.capture.pending + result.review.pending;
  showMessage(pending ? "Some items are still pending" : "Sync complete", pending ? "" : "success");
}));

async function initialize() {
  await loadSettings();
  const auth = await refreshAuthUI();
  await refreshQueueStatus();
  if (auth.authenticated) await refreshSavedWords();
}

async function loadSettings() {
  const settings = await send("settings.get");
  $("api-base-url").value = settings.apiBaseUrl;
  $("source-language").value = settings.sourceLanguage;
  $("translation-language").value = settings.translationLanguage;
  $("save-page-url").checked = settings.savePageUrl !== false;
  $("save-page-title").checked = settings.savePageTitle !== false;
  $("save-context").checked = settings.saveContext !== false;
  $("smart-capture-enabled").checked = settings.smartCaptureEnabled === true;
}

async function refreshAuthUI() {
  const status = await send("auth.status");
  $("signin-section").hidden = status.authenticated;
  $("signed-in-section").hidden = !status.authenticated;
  $("auth-state").classList.toggle("authenticated", status.authenticated);
  $("auth-state-text").textContent = status.authenticated ? "Signed in" : "Signed out";
  const user = status.user;
  $("user-label").textContent = user?.display_name || user?.email || user?.id || "Authenticated";
  $("welcome-title").textContent = status.authenticated ? "Keep the streak going" : "Ready for a new word?";
  return status;
}

async function refreshQueueStatus() {
  const status = await send("outbox.status");
  $("queue-status").textContent = `${status.pending} pending · ${status.failed} failed`;
  document.querySelector(".sync-dot")?.classList.toggle("ok", status.pending === 0 && status.failed === 0);
}

async function refreshSavedWords({ notifyOnError = false } = {}) {
  try {
    const page = await send("vocabulary.list", { limit: 100 });
    savedWords = Array.isArray(page?.items) ? page.items : [];
    savedWordsHasMore = Boolean(page?.nextCursor);
    $("saved-count").textContent = `${savedWords.length}${savedWordsHasMore ? "+" : ""} saved ${savedWords.length === 1 ? "word" : "words"}`;
    renderSavedWords();
  } catch (error) {
    $("saved-count").textContent = "Words unavailable";
    if (notifyOnError) showMessage(error.message || String(error), "error");
  }
}

function renderSavedWords() {
  const query = $("words-search")?.value || "";
  const items = filterVocabulary(savedWords, query, activeWordFilter);
  const list = $("words-list");
  list.replaceChildren(...items.map(buildWordItem));
  $("words-empty").hidden = items.length > 0;
}

function buildWordItem(item) {
  const article = document.createElement("article");
  article.className = "word-item";

  const top = document.createElement("div");
  top.className = "word-item-top";
  const word = document.createElement("strong");
  word.textContent = item.display_text || item.normalized_text || "Vocabulary";
  const status = vocabularyStatus(item);
  const badge = document.createElement("span");
  badge.className = `word-status ${status.className}`;
  badge.textContent = status.label;
  top.append(word, badge);

  const meaning = document.createElement("p");
  meaning.className = "word-meaning";
  meaning.textContent = item.custom_meaning || item.personal_note || "No meaning added yet";

  const meta = document.createElement("div");
  meta.className = "word-meta";
  const language = document.createElement("span");
  language.textContent = `${String(item.source_language || "").toUpperCase()} → ${String(item.translation_language || "").toUpperCase()}`;
  const saved = document.createElement("span");
  saved.textContent = formatSavedTime(item.last_saved_at);
  meta.append(language, saved);
  article.append(top, meaning, meta);
  return article;
}

function showWordsView() {
  $("settings-panel").hidden = true;
  document.querySelector(".save-card").hidden = true;
  $("words-panel").hidden = false;
}
function showSaveView() {
  $("settings-panel").hidden = true;
  $("words-panel").hidden = true;
  document.querySelector(".save-card").hidden = false;
}
function showSettingsView() {
  settingsReturnView = !$("words-panel").hidden ? "words" : "save";
  $("signin-section").hidden = true;
  $("signed-in-section").hidden = true;
  $("settings-panel").hidden = false;
}
async function ensureSmartCapturePermission(enabled) {
  if (!enabled) return;
  const granted = await chrome.permissions.request({ origins: ["https://*/*"] });
  if (!granted) throw new Error("HTTPS page access is required for the selection bubble");
}

function send(type, payload = {}) {
  return new Promise((resolve, reject) => chrome.runtime.sendMessage({ type, ...payload }, (response) => {
    if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
    if (!response?.ok) return reject(new Error(response?.error || "Extension request failed"));
    resolve(response.data);
  }));
}
async function runUIAction(action, finallyAction = null) {
  setBusy(true); showMessage("");
  try { await action(); } catch (error) { showMessage(error.message || String(error), "error"); }
  finally { finallyAction?.(); setBusy(false); }
}
function setBusy(busy) { for (const button of document.querySelectorAll("button")) button.disabled = busy; }
function showMessage(message, kind = "") {
  const element = $("message");
  element.textContent = message;
  element.className = `toast${kind ? ` ${kind}` : ""}`;
}
