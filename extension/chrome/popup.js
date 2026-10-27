import { permissionPatternForBaseUrl } from "./lib/settings.js";
import { initializeTheme } from "./lib/theme.js";
import { getI18n, initializeI18n } from "./lib/i18n.js";

await initializeI18n({ onChange: () => location.reload() });
await initializeTheme();

const $ = (id) => document.getElementById(id);
const t = (key, params = {}) => getI18n().t(key, params);
const settingsForm = $("settings-form");
const signinForm = $("signin-form");
const captureForm = $("capture-form");
let sensePreviewTimer = null;
let sensePreviewGeneration = 0;
let sensePreviewTerm = "";
let selectedSense = null;
let signupMode = false;

await initialize();

settingsForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await runUIAction(async () => {
    const apiBaseUrl = $("api-base-url").value;
    const pattern = permissionPatternForBaseUrl(apiBaseUrl);
    if (pattern.startsWith("https://")) {
      const granted = await chrome.permissions.request({ origins: [pattern] });
      if (!granted) throw new Error(t("settings.permissionApi"));
    }
    const smartCaptureEnabled = $("smart-capture-enabled").checked;
    await ensureSmartCapturePermission(smartCaptureEnabled);
    await send("settings.save", { settings: {
      apiBaseUrl,
      sourceLanguage: $("source-language").value,
      translationLanguage: $("translation-language").value,
      savePageUrl: $("save-page-url").checked,
      savePageTitle: $("save-page-title").checked,
      saveContext: $("save-context").checked,
      smartCaptureEnabled
    }});
    showMessage(t("settings.saved"), "success");
  });
});

signinForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const password = $("password").value;
  const email = $("email").value;
  await runUIAction(async () => {
    if (signupMode) {
      await send("auth.signup", { displayName: $("display-name").value, email, password });
      setAuthMode(false);
      $("display-name").value = "";
      showMessage(t("auth.accountCreated"), "success");
      requestAnimationFrame(() => $("password")?.focus());
      return;
    }
    await send("auth.signin", { email, password });
    $("password").value = "";
    const status = await refreshAuthUI();
    await refreshQueueStatus(status);
    showMessage(t("auth.signedIn"), "success");
    requestAnimationFrame(() => $("capture-text")?.focus());
  }, () => { $("password").value = ""; });
});

$("toggle-auth").addEventListener("click", () => {
  setAuthMode(!signupMode);
  showMessage("");
  $(signupMode ? "display-name" : "email").focus();
});

function setAuthMode(signup) {
  signupMode = signup;
  $("signin-section").dataset.authMode = signup ? "signup" : "signin";
  $("display-name-field").hidden = !signup;
  $("display-name").required = signup;
  $("password").value = "";
  $("password").minLength = signup ? 6 : 1;
  $("password").autocomplete = signup ? "new-password" : "current-password";
  $("password").setAttribute("aria-describedby", signup ? "password-hint" : "");
  $("password-hint").hidden = !signup;
  $("auth-eyebrow").textContent = t(signup ? "auth.getStarted" : "auth.welcomeBack");
  $("auth-heading").textContent = t(signup ? "auth.createAccount" : "auth.saveWhileReading");
  $("auth-description").textContent = t(signup ? "auth.signupDescription" : "auth.popupDescription");
  $("auth-submit").textContent = t(signup ? "auth.createAccount" : "auth.signIn");
  $("auth-switch-copy").textContent = t(signup ? "auth.haveAccount" : "auth.newHere");
  $("toggle-auth").textContent = t(signup ? "auth.signIn" : "auth.createAccount");
}

$("signout").addEventListener("click", () => runUIAction(async () => {
  await send("auth.signout");
  const status = await refreshAuthUI();
  await refreshQueueStatus(status);
  showMessage(t("auth.signedOut"), "success");
}));

$("open-settings").addEventListener("click", () => void showSettingsView());
for (const button of document.querySelectorAll("[data-sso-provider]")) {
  button.addEventListener("click", () => runUIAction(async () => {
    await send("auth.sso.signin", { provider: button.dataset.ssoProvider });
    const status = await refreshAuthUI();
    await refreshQueueStatus(status);
    showMessage(t("auth.signedIn"), "success");
  }, null, button, t("common.opening")));
}

$("open-app").addEventListener("click", () => openAppRoute("#/home"));
$("open-words").addEventListener("click", () => openAppRoute("#/library"));
$("open-review").addEventListener("click", async () => {
  await chrome.tabs.create({ url: chrome.runtime.getURL("review.html") });
  window.close();
});

$("close-settings").addEventListener("click", async () => {
  $("settings-panel").hidden = true;
  await refreshAuthUI();
});

$("capture-text").addEventListener("input", scheduleSensePreview);

captureForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = captureForm.querySelector('button[type="submit"]');
  await runUIAction(async () => {
    const text = $("capture-text").value;
    const result = await send("capture.manual", { capture: {
      text,
      customMeaning: $("custom-meaning").value,
      personalNote: $("personal-note").value,
      preferredSense: normalizeSenseTerm(text) === sensePreviewTerm ? selectedSense : null
    }});
    captureForm.reset();
    clearSensePreview();
    await refreshQueueStatus();
    showMessage(result.pending ? t("capture.savedPending") : t("capture.saved"), result.pending ? "pending" : "success");
    requestAnimationFrame(() => $("capture-text")?.focus());
  }, null, submit, t("common.saving"));
});

$("retry-sync").addEventListener("click", () => runUIAction(async () => {
  const result = await send("outbox.flush");
  await refreshQueueStatus();
  const pending = result.capture.pending + result.review.pending;
  showMessage(pending ? t("sync.pending") : t("sync.complete"), pending ? "pending" : "success");
}));

function scheduleSensePreview() {
  const term = normalizeSenseTerm($("capture-text").value);
  clearTimeout(sensePreviewTimer);
  selectedSense = null;
  sensePreviewTerm = "";
  if (!term || term.includes(" ") || term.length < 2) {
    clearSensePreview();
    return;
  }
  $("sense-preview").hidden = false;
  $("sense-preview-state").textContent = t("capture.lookingUp");
  $("sense-preview-list").replaceChildren();
  const generation = ++sensePreviewGeneration;
  sensePreviewTimer = setTimeout(() => void loadSensePreview(term, generation), 650);
}

async function loadSensePreview(term, generation) {
  try {
    const result = await send("capture.senses.preview", { capture: { text: term } });
    if (generation !== sensePreviewGeneration || normalizeSenseTerm($("capture-text").value) !== term) return;
    const meanings = Array.isArray(result?.meanings) ? result.meanings : [];
    if (!meanings.length) {
      clearSensePreview();
      return;
    }
    sensePreviewTerm = term;
    const recommended = meanings.find((item) => item.recommended) || meanings[0];
    selectedSense = senseChoice(recommended);
    $("sense-preview-state").textContent = meanings.length > 1 ? t("capture.pickSense") : t("capture.suggested");
    $("sense-preview-list").replaceChildren(...meanings.map((meaning) => {
      const label = document.createElement("label");
      label.className = "sense-option";
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "capture-sense";
      radio.checked = meaning.position === recommended.position;
      radio.addEventListener("change", () => { if (radio.checked) selectedSense = senseChoice(meaning); });
      const copy = document.createElement("span");
      copy.className = "sense-option-copy";
      const title = document.createElement("span");
      title.className = "sense-option-title";
      const strong = document.createElement("strong");
      strong.textContent = meaning.meaning_text || meaning.definition_text || t("capture.meaningFallback");
      title.append(strong);
      if (meaning.part_of_speech) {
        const pos = document.createElement("small");
        pos.textContent = meaning.part_of_speech;
        title.append(pos);
      }
      copy.append(title);
      const detail = meaning.definition_en || meaning.example_sentence || "";
      if (detail) {
        const small = document.createElement("small");
        small.textContent = detail;
        copy.append(small);
      }
      const synonyms = Array.isArray(meaning.synonyms) ? meaning.synonyms.map((value) => String(value || "").trim()).filter(Boolean).slice(0, 4) : [];
      if (synonyms.length) {
        const small = document.createElement("small");
        small.textContent = t("capture.synonyms", { items: synonyms.join(", ") });
        copy.append(small);
      }
      label.append(radio, copy);
      return label;
    }));
  } catch {
    if (generation !== sensePreviewGeneration) return;
    clearSensePreview();
  }
}

function senseChoice(meaning) {
  return {
    position: Number(meaning?.position || 0),
    part_of_speech: String(meaning?.part_of_speech || ""),
    definition_en: String(meaning?.definition_en || "")
  };
}

function normalizeSenseTerm(value) {
  return String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
}

function clearSensePreview() {
  clearTimeout(sensePreviewTimer);
  sensePreviewGeneration++;
  sensePreviewTerm = "";
  selectedSense = null;
  $("sense-preview").hidden = true;
  $("sense-preview-state").textContent = "";
  $("sense-preview-list").replaceChildren();
}

async function initialize() {
  await loadSettings();
  await refreshSSOProviders();
  const status = await refreshAuthUI();
  await refreshQueueStatus(status);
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

async function refreshSSOProviders() {
  const container = $("popup-sso");
  try {
    const providers = await send("auth.sso.providers");
    let visible = false;
    for (const button of document.querySelectorAll("[data-sso-provider]")) {
      const enabled = providers?.[button.dataset.ssoProvider] === true;
      button.hidden = !enabled;
      visible ||= enabled;
    }
    container.hidden = !visible;
  } catch {
    container.hidden = true;
  }
}

async function refreshAuthUI() {
  const status = await send("auth.status");
  $("signin-section").hidden = status.authenticated;
  $("signed-in-section").hidden = !status.authenticated;
  if (!$("settings-panel").hidden) {
    $("signin-section").hidden = true;
    $("signed-in-section").hidden = true;
  }
  return status;
}

async function refreshQueueStatus(authStatus = null) {
  const syncBar = document.querySelector(".sync-bar");
  const retrySync = $("retry-sync");
  const auth = authStatus || await send("auth.status").catch(() => ({ authenticated: false }));
  try {
    const status = await send("outbox.status");
    const hasQueuedWork = Boolean(status.pending || status.failed);
    syncBar.hidden = !auth.authenticated && !hasQueuedWork;
    retrySync.hidden = !auth.authenticated;
    $("queue-status").textContent = hasQueuedWork ? t("sync.status", { pending: status.pending, failed: status.failed }) : t("sync.everything");
    document.querySelector(".sync-dot")?.classList.toggle("ok", auth.authenticated && !hasQueuedWork);
  } catch {
    syncBar.hidden = !auth.authenticated;
    retrySync.hidden = !auth.authenticated;
    $("queue-status").textContent = t("sync.unavailable");
    document.querySelector(".sync-dot")?.classList.remove("ok");
  }
}

async function showSettingsView() {
  // Settings has an explicit Save action. Re-read persisted values whenever the
  // panel opens so closing with Done behaves like a discard instead of leaving
  // unsaved values visible on the next visit.
  await loadSettings().catch(() => {});
  $("signin-section").hidden = true;
  $("signed-in-section").hidden = true;
  $("settings-panel").hidden = false;
}

async function openAppRoute(route) {
  await chrome.tabs.create({ url: chrome.runtime.getURL(`app.html${route}`) });
  window.close();
}

async function ensureSmartCapturePermission(enabled) {
  if (!enabled) return;
  const granted = await chrome.permissions.request({ origins: ["https://*/*"] });
  if (!granted) throw new Error(t("settings.permissionSelection"));
}

function send(type, payload = {}) {
  return new Promise((resolve, reject) => chrome.runtime.sendMessage({ type, ...payload }, (response) => {
    if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
    if (!response?.ok) return reject(new Error(response?.error || "Extension request failed"));
    resolve(response.data);
  }));
}

async function runUIAction(action, finallyAction = null, activeButton = null, busyText = "") {
  const originalText = activeButton?.textContent || "";
  setBusy(true);
  if (activeButton && busyText) activeButton.textContent = busyText;
  showMessage("");
  try {
    await action();
  } catch (error) {
    showMessage(error.message || String(error), "error");
  } finally {
    finallyAction?.();
    if (activeButton?.isConnected && busyText) activeButton.textContent = originalText;
    setBusy(false);
  }
}

function setBusy(busy) {
  for (const button of document.querySelectorAll("button")) button.disabled = busy;
}

function showMessage(message, kind = "") {
  const element = $("message");
  element.textContent = message;
  element.className = `toast${kind ? ` ${kind}` : ""}`;
}
