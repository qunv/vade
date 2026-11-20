// Real-Chrome runtime gate for the React extension (dist/extension) against the real
// API started by scripts/test-release-runtime.sh. Replaces the vanilla
// extension/chrome/tests/runtime-gate.mjs: the learning screens moved to the web app
// (covered by make test-web-e2e), so this gate covers what the extension still owns.
import http from "node:http";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const root = fileURLToPath(new URL("..", import.meta.url));
const chromeBin = process.env.CHROME_BIN || "/usr/bin/google-chrome-stable";
const apiBaseUrl = required("VADE_RUNTIME_BASE_URL");
const email = required("VADE_CHROME_GATE_EMAIL");
const credential = required("VADE_CHROME_GATE_CREDENTIAL");
const userDataDir = required("VADE_CHROME_USER_DATA_DIR");

const browser = await puppeteer.launch({
  executablePath: chromeBin,
  headless: true,
  userDataDir,
  enableExtensions: [join(root, "dist/extension")],
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
});

const errors = [];
try {
  const workerTarget = await browser.waitForTarget(
    (target) => target.type() === "service_worker" && target.url().endsWith("/service-worker.js"),
    { timeout: 15000 },
  );
  const extensionId = new URL(workerTarget.url()).host;
  const worker = await workerTarget.worker();
  console.log(`extension_worker=PASS id=${extensionId}`);

  const popup = await browser.newPage();
  popup.on("pageerror", (error) => errors.push(`popup: ${error.message}`));
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.waitForSelector("#auth-heading");

  // Settings: the API URL is saved through the popup form and survives a reload.
  await popup.click("::-p-aria(Open browser settings)");
  await popup.waitForSelector('input[name="apiBaseUrl"]');
  await popup.$eval('input[name="apiBaseUrl"]', (input) => input.closest("details")?.setAttribute("open", ""));
  await popup.click('input[name="apiBaseUrl"]', { count: 3 });
  await popup.type('input[name="apiBaseUrl"]', apiBaseUrl);
  await popup.click("::-p-text(Save settings)");
  await waitForMessage(popup, "Settings saved");
  const savedSettings = await popup.evaluate(async () => (await chrome.storage.local.get("settings")).settings);
  assert(savedSettings?.apiBaseUrl === apiBaseUrl, `API URL not saved: ${JSON.stringify(savedSettings)}`);
  await popup.reload();
  await popup.waitForSelector("#auth-heading");
  const ssoVisible = await popup.$$eval(
    "[data-sso-provider], button[aria-label*='Google'], button[aria-label*='Apple']",
    (els) => els.filter((el) => el.offsetParent !== null).map((el) => el.textContent),
  );
  assert(ssoVisible.length === 0, `unconfigured SSO providers leaked into the popup: ${JSON.stringify(ssoVisible)}`);
  console.log("popup_settings=PASS");

  // Sign up from the popup, then sign in and out.
  const signupEmail = `chrome-signup-${Date.now()}@example.test`;
  await popup.click("::-p-text(Create account)");
  await popup.waitForSelector('input[name="displayName"]');
  await popup.type('input[name="displayName"]', "Chrome Signup Learner");
  await popup.type('input[name="email"]', signupEmail);
  await popup.type('input[name="password"]', credential);
  await popup.click('form[aria-labelledby="auth-heading"] button[type="submit"]');
  await waitForMessage(popup, "Account created");
  assert(await popup.$eval('input[name="password"]', (el) => el.value === ""), "sign-up kept the password in the form");
  await popup.type('input[name="password"]', credential);
  await popup.click('form[aria-labelledby="auth-heading"] button[type="submit"]');
  await popup.waitForSelector('textarea[name="text"]', { timeout: 15000 });
  await popup.click("::-p-aria(Sign out)");
  await popup.waitForSelector("#auth-heading");
  console.log("popup_signup_and_signin=PASS");

  await popup.$eval('input[name="email"]', (el) => {
    el.value = "";
  });
  await signIn(popup, email, credential);
  console.log("popup_signin=PASS");

  // Tokens live only in session storage, never in local storage.
  const storage = await popup.evaluate(async () => {
    const [local, session] = await Promise.all([chrome.storage.local.get(null), chrome.storage.session.get(null)]);
    return {
      localHasAuth: Object.keys(local).some((key) => key.startsWith("auth.")),
      sessionHasAccess: Boolean(session["auth.access"]),
      sessionHasRefresh: Boolean(session["auth.refresh"]),
      installation: Boolean(local.installationId && local.installationKey),
    };
  });
  assert(!storage.localHasAuth, "auth material leaked to chrome.storage.local");
  assert(
    storage.sessionHasAccess && storage.sessionHasRefresh,
    `session auth material missing: ${JSON.stringify(storage)}`,
  );
  assert(storage.installation, "client registration did not store the installation");
  console.log(`auth_storage=PASS ${JSON.stringify(storage)}`);

  // Quick capture with a custom meaning reaches the server through the worker.
  const word = `ChromeGate${Date.now()}`;
  await popup.type('textarea[name="text"]', word);
  await popup.click("::-p-text(Add meaning or note)");
  await popup.type('[name="customMeaning"]', "nghĩa kiểm thử");
  await popup.click('form:has(textarea[name="text"]) button[type="submit"]');
  await waitForMessage(popup, "Vocabulary saved");
  const library = await apiWithToken(popup, "/v1/vocabulary?limit=20");
  assert(JSON.stringify(library).includes(word), `popup capture missing from the library: ${word}`);
  console.log(`popup_capture=PASS word=${word}`);

  // Capture privacy toggles persist to the device settings the worker reads.
  await popup.click("::-p-aria(Open browser settings)");
  await popup.waitForSelector('input[name="apiBaseUrl"]');
  await popup.$eval("details:has(input[type=checkbox])", (details) => details.setAttribute("open", ""));
  await popup.click("::-p-text(Save page URL)");
  await popup.click("::-p-text(Save surrounding context)");
  await popup.click("::-p-text(Save settings)");
  await waitForMessage(popup, "Settings saved");
  const privacy = await popup.evaluate(async () => (await chrome.storage.local.get("settings")).settings);
  assert(
    privacy.savePageUrl === false && privacy.saveContext === false && privacy.savePageTitle === true,
    `privacy toggles not saved: ${JSON.stringify(privacy)}`,
  );
  await popup.evaluate(async () => {
    const { settings } = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({ settings: { ...settings, savePageUrl: true, saveContext: true } });
  });
  console.log(
    `capture_privacy_settings=PASS ${JSON.stringify({ savePageUrl: privacy.savePageUrl, saveContext: privacy.saveContext })}`,
  );

  // Reminders: the worker keeps its safety alarm and a context menu after sign-in.
  const background = await worker.evaluate(async () => ({
    alarms: (await chrome.alarms.getAll()).map((alarm) => alarm.name),
    badge: await chrome.action.getBadgeText({}),
  }));
  assert(background.alarms.includes("vade-review-safety-sync"), `safety alarm missing: ${JSON.stringify(background)}`);
  assert(background.badge === "", `badge shows pending work after a synced capture: ${JSON.stringify(background)}`);
  console.log(`worker_background=PASS ${JSON.stringify(background)}`);

  await smartCaptureGate(popup, word);

  if (errors.length) throw new Error(`runtime errors:\n${errors.join("\n")}`);
  console.log(`CHROME_RUNTIME_GATE=PASS extension_id=${extensionId} word=${word}`);
} finally {
  await browser.close();
}

/** Smart Capture against a real page on 127.0.0.1 (granted by the default host permissions). */
async function smartCaptureGate(popup, existingWord) {
  const smartWord = `SmartCapture${Date.now()}`;
  // The host page swallows pointer events in the capture phase, like some real sites do.
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(
      '<!doctype html><html><body><main><p id="smart-source">Smart capture fixture</p></main>' +
        '<script>document.addEventListener("pointerdown",e=>e.stopImmediatePropagation(),true);</script></body></html>',
    );
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const pageUrl = `http://127.0.0.1:${server.address().port}/`;
  try {
    const page = await browser.newPage();
    page.on("pageerror", (error) => errors.push(`smart page: ${error.message}`));
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
    await page.goto(pageUrl);

    // An older instance already in the tab must be taken over, not duplicated.
    await page.evaluate(() => {
      globalThis.__vadeSmartCaptureInstalled = "legacy-instance";
      const stale = document.createElement("div");
      stale.id = "vade-smart-capture-host";
      stale.dataset.legacyFixture = "preexisting";
      document.documentElement.append(stale);
    });

    // Enabling the setting registers the content script and injects it into open tabs.
    await popup.evaluate(async () => {
      const { settings } = await chrome.storage.local.get("settings");
      await chrome.storage.local.set({ settings: { ...settings, smartCaptureEnabled: true } });
    });
    await popup.waitForFunction(
      async () =>
        (await chrome.scripting.getRegisteredContentScripts()).some((script) => script.id === "vade-smart-capture"),
      { timeout: 10000, polling: 200 },
    );
    await page.waitForFunction(
      () => document.querySelectorAll('#vade-smart-capture-host[data-legacy-fixture="preexisting"]').length === 0,
      { timeout: 10000 },
    );
    console.log("smart_capture_legacy_takeover=PASS");

    const select = (text, sentence) =>
      page.evaluate(
        (selected, context) => {
          const paragraph = document.querySelector("#smart-source");
          if (context) paragraph.textContent = context;
          const node = paragraph.firstChild;
          const start = node.textContent.indexOf(selected);
          const range = document.createRange();
          range.setStart(node, start);
          range.setEnd(node, start + selected.length);
          const selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          paragraph.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, composed: true }));
        },
        text,
        sentence,
      );
    const hostState = () =>
      page.$eval("#vade-smart-capture-host", (host) => ({
        hidden: host.hidden,
        display: getComputedStyle(host).display,
        width: host.getBoundingClientRect().width,
      }));
    const visibleBubble = () =>
      page.waitForFunction(() => {
        const host = document.querySelector("#vade-smart-capture-host");
        return host && !host.hidden && host.shadowRoot?.querySelector("button.primary")?.textContent === "Save to Vade";
      });

    await select(smartWord, `This context contains ${smartWord} for the runtime gate.`);
    await page.waitForFunction(
      (expected) => {
        const host = document.querySelector("#vade-smart-capture-host");
        return host?.dataset.theme === "dark" && host.shadowRoot?.querySelector(".term")?.textContent === expected;
      },
      { timeout: 10000 },
      smartWord,
    );
    await page.waitForFunction(
      () =>
        ["preview-ready", "preview-unavailable", "ready"].includes(
          document.querySelector("#vade-smart-capture-host")?.shadowRoot?.querySelector(".shell")?.dataset.state ?? "",
        ),
      { timeout: 15000 },
    );
    console.log("smart_capture_preview=PASS");

    await page.evaluate(() =>
      document
        .querySelector("#vade-smart-capture-host")
        ?.shadowRoot?.querySelector(".header-actions button:last-child")
        ?.click(),
    );
    await new Promise((resolve) => setTimeout(resolve, 100));
    let state = await hostState();
    assert(
      state.hidden && state.display === "none" && state.width === 0,
      `close button did not dismiss: ${JSON.stringify(state)}`,
    );
    console.log("smart_capture_close_button=PASS");

    await select(smartWord);
    await visibleBubble();
    await page.mouse.click(1, 1);
    await new Promise((resolve) => setTimeout(resolve, 100));
    state = await hostState();
    assert(
      state.hidden && state.display === "none" && state.width === 0,
      `outside click did not dismiss: ${JSON.stringify(state)}`,
    );
    console.log("smart_capture_outside_dismiss=PASS");

    // Save: exactly one NEW item (saving is not starting to learn), outbox clean.
    await select(smartWord);
    await visibleBubble();
    const before = await apiWithToken(
      popup,
      `/v1/library?q=${encodeURIComponent(smartWord)}&status=ACTIVE&limit=10&offset=0`,
    );
    assert(before.total === 0, `fixture word already existed: ${JSON.stringify(before)}`);
    await page.evaluate(() =>
      document.querySelector("#vade-smart-capture-host")?.shadowRoot?.querySelector("button.primary")?.click(),
    );
    await page.waitForFunction(
      () => {
        const root = document.querySelector("#vade-smart-capture-host")?.shadowRoot;
        return (
          root?.querySelector(".saved-status")?.textContent?.includes("Saved") &&
          root?.querySelector("button.text-action")
        );
      },
      { timeout: 15000 },
    );
    const saved = await apiWithToken(
      popup,
      `/v1/library?q=${encodeURIComponent(smartWord)}&status=ACTIVE&limit=10&offset=0`,
    );
    assert(
      saved.total === 1 && saved.items[0]?.learning_state === "NEW",
      `smart capture save wrong: ${JSON.stringify(saved)}`,
    );

    // A word saved earlier (from the popup, with a custom meaning) shows as already saved.
    await page.evaluate(() =>
      document
        .querySelector("#vade-smart-capture-host")
        ?.shadowRoot?.querySelector(".header-actions button:last-child")
        ?.click(),
    );
    await select(existingWord, `This context contains ${existingWord} as an already saved word.`);
    await page.waitForFunction(
      (meaning) => {
        const root = document.querySelector("#vade-smart-capture-host")?.shadowRoot;
        const meta = root?.querySelector(".meta")?.textContent ?? "";
        return (
          meta.includes("EN → VI") &&
          meta.includes("Saved") &&
          root?.querySelector(".saved-meaning")?.textContent?.trim() === meaning &&
          root?.querySelector("button.text-action")?.textContent?.includes("Open")
        );
      },
      { timeout: 15000 },
      "nghĩa kiểm thử",
    );
    console.log("smart_capture_existing_translation=PASS");

    // "Open" goes to the web app (signed in through a handoff), never to an extension page.
    const opened = browser.waitForTarget((target) => target.url().startsWith(`${apiBaseUrl}/`), { timeout: 10000 });
    await page.evaluate(() =>
      document.querySelector("#vade-smart-capture-host")?.shadowRoot?.querySelector("button.text-action")?.click(),
    );
    const target = await opened;
    assert(/\/(auth\/handoff|library)/.test(target.url()), `smart.open went elsewhere: ${target.url()}`);
    await (await target.page())?.close();

    const outbox = await popup.evaluate(
      () =>
        new Promise((resolve, reject) =>
          chrome.runtime.sendMessage({ type: "outbox.status", payload: {} }, (reply) =>
            reply?.ok ? resolve(reply.data) : reject(new Error(JSON.stringify(reply?.error))),
          ),
        ),
    );
    assert(
      outbox.capture.pending === 0 && outbox.capture.failed === 0,
      `smart capture outbox not clean: ${JSON.stringify(outbox)}`,
    );
    console.log(`smart_capture_ui=PASS word=${smartWord}`);
    await page.close();
  } finally {
    server.close();
  }
}

async function signIn(page, address, password) {
  await page.type('input[name="email"]', address);
  await page.type('input[name="password"]', password);
  await page.click('form[aria-labelledby="auth-heading"] button[type="submit"]');
  await page.waitForSelector('textarea[name="text"]', { timeout: 15000 });
}

/** Calls the API with the worker's access token, read from session storage by an extension page. */
async function apiWithToken(page, path) {
  const token = await page.evaluate(async () => (await chrome.storage.session.get("auth.access"))["auth.access"]);
  const response = await fetch(`${apiBaseUrl}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`${path} → ${response.status}`);
  return (await response.json()).data;
}

async function waitForMessage(page, expected) {
  await page.waitForFunction(
    (message) => [...document.querySelectorAll('[role="status"]')].some((el) => el.textContent?.includes(message)),
    { timeout: 15000 },
    expected,
  );
}

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
