// Real-Chrome resilience gate for the React extension against the real API
// (scripts/test-release-runtime.sh with VADE_CHROME_RUNTIME_SCRIPT=resilience).
// Reviews moved to the web app: offline answers and two-device conflicts are covered
// by make test-web-e2e (frontend/e2e/study.spec.ts). This gate covers what the
// extension still owns: the durable capture outbox and browser restarts.
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const root = fileURLToPath(new URL("..", import.meta.url));
const chromeBin = process.env.CHROME_BIN || "/usr/bin/google-chrome-stable";
const apiBaseUrl = required("VADE_RUNTIME_BASE_URL");
const email = required("VADE_CHROME_GATE_EMAIL");
const credential = required("VADE_CHROME_GATE_CREDENTIAL");
const profile = `${required("VADE_CHROME_USER_DATA_DIR")}-resilience`;

let browser = await launch();
try {
  let runtime = await openRuntime(browser);
  await configure(runtime.popup);
  await signIn(runtime.popup);
  const initial = await runtime.popup.evaluate(async () =>
    chrome.storage.local.get(["installationId", "installationKey"]),
  );
  assert(initial.installationId && initial.installationKey, "installation identity missing before the restart test");

  // Offline: the capture is stored durably and reported as pending.
  const network = await runtime.workerTarget.createCDPSession();
  await setOffline(network, true);
  const word = `OfflineCapture${Date.now()}`;
  await capture(runtime.popup, word);
  await waitForMessage(runtime.popup, "Saved locally; sync is pending");
  let status = await send(runtime.popup, "outbox.status");
  assert(status.capture.pending === 1, `offline capture was not queued: ${JSON.stringify(status)}`);
  const badge = await runtime.worker.evaluate(() => chrome.action.getBadgeText({}));
  assert(badge === "1", `badge does not show the pending capture: ${badge}`);
  console.log("offline_capture_queue=PASS");

  // Back online: one flush sends it and the server has it.
  await setOffline(network, false);
  status = await send(runtime.popup, "outbox.flush");
  assert(
    status.capture.pending === 0 && status.capture.failed === 0,
    `capture queue did not flush: ${JSON.stringify(status)}`,
  );
  const library = await apiWithToken(runtime.popup, "/v1/vocabulary?limit=20");
  assert(JSON.stringify(library).includes(word), "offline capture missing from the library after reconnect");
  console.log("offline_capture_reconnect=PASS");

  // Restart: installation persists, the session does not, the safety alarm comes back.
  await browser.close();
  browser = await launch();
  runtime = await openRuntime(browser);
  const after = await runtime.popup.evaluate(async () => ({
    local: await chrome.storage.local.get(["installationId", "installationKey", "settings"]),
    session: await chrome.storage.session.get(null),
    alarms: (await chrome.alarms.getAll()).map((alarm) => alarm.name),
  }));
  assert(after.local.installationKey === initial.installationKey, "installation key did not survive the restart");
  assert(after.local.installationId === initial.installationId, "installation id did not survive the restart");
  assert(after.local.settings?.apiBaseUrl === apiBaseUrl, "settings did not survive the restart");
  assert(!after.session["auth.access"] && !after.session["auth.refresh"], "session tokens survived a browser restart");
  assert(
    after.alarms.includes("vade-review-safety-sync"),
    `safety alarm missing after restart: ${JSON.stringify(after.alarms)}`,
  );

  await signIn(runtime.popup);
  const again = await runtime.popup.evaluate(async () =>
    chrome.storage.local.get(["installationId", "installationKey"]),
  );
  assert(again.installationId === initial.installationId, "signing in after a restart registered a new installation");
  console.log("browser_restart_resync=PASS");
  console.log("CHROME_RESILIENCE_GATE=PASS");
} finally {
  await browser.close();
}

function launch() {
  return puppeteer.launch({
    executablePath: chromeBin,
    headless: true,
    userDataDir: profile,
    enableExtensions: [join(root, "dist/extension")],
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
  });
}

async function openRuntime(current) {
  const workerTarget = await current.waitForTarget(
    (target) => target.type() === "service_worker" && target.url().endsWith("/service-worker.js"),
    { timeout: 15000 },
  );
  const popup = await current.newPage();
  await popup.goto(`chrome-extension://${new URL(workerTarget.url()).host}/popup.html`);
  await popup.waitForSelector("#auth-heading");
  return { workerTarget, worker: await workerTarget.worker(), popup };
}

async function configure(popup) {
  await popup.evaluate((url) => chrome.storage.local.set({ settings: { apiBaseUrl: url } }), apiBaseUrl);
}

async function signIn(popup) {
  await popup.waitForSelector('input[name="email"]');
  await popup.type('input[name="email"]', email);
  await popup.type('input[name="password"]', credential);
  await popup.click('form[aria-labelledby="auth-heading"] button[type="submit"]');
  await popup.waitForSelector('textarea[name="text"]', { timeout: 15000 });
}

async function capture(popup, text) {
  await popup.type('textarea[name="text"]', text);
  await popup.click('form:has(textarea[name="text"]) button[type="submit"]');
}

function send(popup, type, payload = {}) {
  return popup.evaluate(
    (message) =>
      new Promise((resolve, reject) =>
        chrome.runtime.sendMessage(message, (reply) => {
          if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
          if (!reply?.ok) return reject(new Error(JSON.stringify(reply?.error)));
          resolve(reply.data);
        }),
      ),
    { type, payload },
  );
}

async function apiWithToken(page, path) {
  const token = await page.evaluate(async () => (await chrome.storage.session.get("auth.access"))["auth.access"]);
  const response = await fetch(`${apiBaseUrl}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`${path} → ${response.status}`);
  return (await response.json()).data;
}

async function setOffline(session, offline) {
  await session.send("Network.enable");
  await session.send("Network.emulateNetworkConditions", {
    offline,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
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
