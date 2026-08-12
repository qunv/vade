import { permissionPatternForBaseUrl } from "./lib/settings.js";
import { initializeTheme } from "./lib/theme.js";

await initializeTheme();

const $ = (id) => document.getElementById(id);
const settingsForm = $("settings-form");
const signinForm = $("signin-form");
const captureForm = $("capture-form");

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
    await send("settings.save", { settings: {
      apiBaseUrl,
      sourceLanguage: $("source-language").value,
      translationLanguage: $("translation-language").value,
      savePageUrl: $("save-page-url").checked,
      savePageTitle: $("save-page-title").checked,
      saveContext: $("save-context").checked,
      smartCaptureEnabled
    }});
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
    await refreshQueueStatus();
    showMessage("Signed in", "success");
    requestAnimationFrame(() => $("capture-text")?.focus());
  }, () => { $("password").value = ""; });
});

$("signout").addEventListener("click", () => runUIAction(async () => {
  await send("auth.signout");
  await refreshAuthUI();
  showMessage("Signed out", "success");
}));

$("open-settings").addEventListener("click", showSettingsView);
for (const button of document.querySelectorAll("[data-sso-provider]")) {
  button.addEventListener("click", () => runUIAction(async () => {
    await send("auth.sso.signin", { provider: button.dataset.ssoProvider });
    await refreshAuthUI();
    await refreshQueueStatus();
    showMessage("Signed in", "success");
  }, null, button, "Opening…"));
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

captureForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = captureForm.querySelector('button[type="submit"]');
  await runUIAction(async () => {
    const result = await send("capture.manual", { capture: {
      text: $("capture-text").value,
      customMeaning: $("custom-meaning").value,
      personalNote: $("personal-note").value
    }});
    captureForm.reset();
    await refreshQueueStatus();
    showMessage(result.pending ? "Saved locally; sync is pending" : "Vocabulary saved", "success");
    requestAnimationFrame(() => $("capture-text")?.focus());
  }, null, submit, "Saving…");
});

$("retry-sync").addEventListener("click", () => runUIAction(async () => {
  const result = await send("outbox.flush");
  await refreshQueueStatus();
  const pending = result.capture.pending + result.review.pending;
  showMessage(pending ? "Some items are still pending" : "Sync complete", pending ? "" : "success");
}));

async function initialize() {
  await loadSettings();
  await refreshSSOProviders();
  await refreshAuthUI();
  await refreshQueueStatus();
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

async function refreshQueueStatus() {
  try {
    const status = await send("outbox.status");
    $("queue-status").textContent = status.pending || status.failed ? `${status.pending} pending · ${status.failed} failed` : "Everything synced";
    document.querySelector(".sync-dot")?.classList.toggle("ok", status.pending === 0 && status.failed === 0);
  } catch {
    $("queue-status").textContent = "Sync unavailable";
    document.querySelector(".sync-dot")?.classList.remove("ok");
  }
}

function showSettingsView() {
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
  if (!granted) throw new Error("HTTPS page access is required for the selection bubble");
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
