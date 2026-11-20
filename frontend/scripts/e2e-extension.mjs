// Extension ↔ web end-to-end against the real API started by scripts/test-web-e2e.sh.
// Loads dist/extension into real Chrome (Puppeteer; Playwright's branded-Chrome path
// cannot load unpacked extensions), signs in through the popup, captures a word through
// the service worker, then checks that "Open Vade Today" lands on the web app signed in.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const root = fileURLToPath(new URL("..", import.meta.url));
const origin = process.env.VADE_WEB_E2E_URL;
if (!origin) throw new Error("VADE_WEB_E2E_URL is required (run through make test-web-e2e)");
const chromeBin = process.env.CHROME_BIN || "/usr/bin/google-chrome-stable";

const email = `ext-${Date.now()}@example.com`;
const password = "e2e-pass-123";
const word = "serendipity";

async function api(path, init = {}) {
  const response = await fetch(`${origin}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init.headers },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${init.method ?? "GET"} ${path} → ${response.status} ${JSON.stringify(body)}`);
  return body.data ?? body;
}

const step = (name) => console.log(`extension_e2e: ${name}`);
const userDataDir = mkdtempSync(join(tmpdir(), "vade-extension-e2e-"));
const browser = await puppeteer.launch({
  executablePath: chromeBin,
  headless: true,
  userDataDir,
  enableExtensions: [join(root, "dist/extension")],
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
});

const errors = [];
const watch = (page, label) => {
  page.on("pageerror", (error) => errors.push(`${label}: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error" && !/status of 40[13]/.test(message.text()))
      errors.push(`${label}: ${message.text()}`);
  });
};

try {
  await api("/v1/auth/signup", { method: "POST", body: JSON.stringify({ display_name: "Ext E2E", email, password }) });

  const workerTarget = await browser.waitForTarget(
    (target) => target.type() === "service_worker" && target.url().endsWith("/service-worker.js"),
    { timeout: 15000 },
  );
  const extensionId = new URL(workerTarget.url()).host;
  const worker = await workerTarget.worker();
  // Point the extension at the disposable API (the default is localhost:18081).
  await worker.evaluate((apiBaseUrl) => chrome.storage.local.set({ settings: { apiBaseUrl } }), origin);
  step("worker ready, API configured");

  const popup = await browser.newPage();
  watch(popup, "popup");
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.waitForSelector("#auth-heading");
  await popup.type('input[name="email"]', email);
  await popup.type('input[name="password"]', password);
  await popup.click('form[aria-labelledby="auth-heading"] button[type="submit"]');
  await popup.waitForSelector('textarea[name="text"]', { timeout: 15000 }).catch(async (error) => {
    throw new Error(`popup did not sign in: ${await popup.evaluate(() => document.body.innerText)}`, { cause: error });
  });
  step("signed in through the popup");

  await popup.type('textarea[name="text"]', word);
  await popup.click('form:has(textarea[name="text"]) button[type="submit"]');
  await popup.waitForFunction(() => document.body.innerText.includes("Vocabulary saved"), { timeout: 15000 });
  const signin = await api("/v1/auth/signin", { method: "POST", body: JSON.stringify({ email, password }) });
  const library = await api("/v1/vocabulary?limit=10", { headers: { Authorization: `Bearer ${signin.access_token}` } });
  if (!JSON.stringify(library).includes(word))
    throw new Error(`captured word missing from the library: ${JSON.stringify(library)}`);
  step("captured a word through the service worker");

  const webTarget = browser.waitForTarget((target) => target.url().startsWith(`${origin}/`), { timeout: 15000 });
  await popup.click('button[aria-label="Open Vade Today"]');
  const web = await (await webTarget).page();
  watch(web, "web");
  await web.waitForFunction(() => location.pathname === "/home" && !location.hash, { timeout: 15000 });
  await web.waitForSelector("main h1", { timeout: 15000 });
  // Signed in: the shell renders and a reload keeps the session (refresh cookie from the handoff).
  await web.reload();
  await web.waitForFunction(() => location.pathname === "/home", { timeout: 15000 });
  await web.waitForSelector("main h1", { timeout: 15000 });
  step("Open Vade Today → web /home signed in, survives reload");

  if (errors.length) throw new Error(`console errors:\n${errors.join("\n")}`);
  console.log("EXTENSION_WEB_E2E=PASS");
} finally {
  await browser.close();
  rmSync(userDataDir, { recursive: true, force: true });
}
