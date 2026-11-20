// Loads dist/extension into real Chrome and serves dist/web under the planned
// production CSP, then checks both render without page or console errors.
// Usage: npm run build && npm run smoke:chrome   (CHROME_BIN overrides the binary)
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const root = fileURLToPath(new URL("..", import.meta.url));
const extDir = join(root, "dist/extension");
const webDir = join(root, "dist/web");
const chromeBin = process.env.CHROME_BIN || "/usr/bin/google-chrome-stable";
const csp = "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'";
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };

// Minimal stand-in for the Go SPA handler: real files are served, everything else gets index.html.
const server = createServer((req, res) => {
  if (req.url.startsWith("/v1/")) {
    // No API here: every session request reports "no web session".
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error_code: "AUTH_WEB_SESSION_MISSING", message: "No web session" }));
    return;
  }
  const path = normalize(join(webDir, decodeURIComponent(new URL(req.url, "http://x").pathname)));
  const file = path.startsWith(webDir) && extname(path) && existsSync(path) ? path : join(webDir, "index.html");
  res.setHeader("Content-Security-Policy", csp);
  res.setHeader("Content-Type", types[extname(file)] ?? "application/octet-stream");
  res.end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://localhost:${server.address().port}`;

const userDataDir = mkdtempSync(join(tmpdir(), "vade-frontend-smoke-"));
const browser = await puppeteer.launch({
  executablePath: chromeBin,
  headless: true,
  userDataDir,
  enableExtensions: [extDir],
  defaultViewport: null,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--window-size=1280,900"],
});

const errors = [];
const watch = (page, label) => {
  page.on("pageerror", (error) => errors.push(`${label}: ${error.message}`));
  page.on("console", (message) => {
    // A signed-out visit legitimately gets 401s from /v1; anything else (CSP, JS) is a failure.
    if (message.type() !== "error" || /status of 401/.test(message.text())) return;
    errors.push(`${label}: ${message.text()}`);
  });
};
const expectText = async (page, expected) => {
  const text = await page.$eval("main", (el) => el.textContent);
  if (!text.includes(expected)) throw new Error(`expected "${expected}" in "${text}"`);
};

try {
  const worker = await browser.waitForTarget(
    (t) => t.type() === "service_worker" && t.url().endsWith("/service-worker.js"),
    { timeout: 15000 },
  );
  const extensionId = new URL(worker.url()).host;

  const popup = await browser.newPage();
  watch(popup, "popup");
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  // Signed out (the worker has no session): the React popup renders its sign-in card.
  await popup.waitForSelector("#auth-heading");
  await expectText(popup, "Sign in");
  const popupFont = await popup.evaluate(async () => {
    await document.fonts.ready;
    return getComputedStyle(document.querySelector("#auth-heading")).fontFamily;
  });
  if (!popupFont.includes("Be Vietnam Pro")) throw new Error(`popup does not use the app font: ${popupFont}`);
  console.log("extension_popup=PASS");

  await popup.close();
  // The real toolbar popup: Chrome sizes it from the page, so check the opened
  // action popup (not a tab) in both themes and languages.
  const workerHandle = await worker.worker();
  for (const [themeMode, uiLocale] of [
    ["light", "en"],
    ["dark", "vi"],
  ]) {
    await workerHandle.evaluate((settings) => chrome.storage.local.set({ settings }), {
      apiBaseUrl: "http://127.0.0.1:65534",
      themeMode,
      uiLocale,
    });
    const opened = browser.waitForTarget((target) => target.url().endsWith("/popup.html"), { timeout: 10000 });
    await workerHandle.evaluate(() => chrome.action.openPopup());
    const toolbar = await (await opened).asPage();
    watch(toolbar, `toolbar-${themeMode}`);
    await toolbar.waitForSelector("#auth-heading", { visible: true });
    await toolbar.waitForFunction(
      (theme, lang) => document.documentElement.dataset.theme === theme && document.documentElement.lang === lang,
      {},
      themeMode,
      uiLocale,
    );
    const size = await toolbar.evaluate(() => ({
      width: Math.round(document.documentElement.getBoundingClientRect().width),
      overflow: document.documentElement.scrollWidth > innerWidth,
      email: Math.round(document.querySelector('input[name="email"]').getBoundingClientRect().width),
    }));
    if (size.width !== 404 || size.overflow || size.email < 300) {
      throw new Error(`toolbar popup (${themeMode}, ${uiLocale}) sized wrongly: ${JSON.stringify(size)}`);
    }
    await toolbar.close();
  }
  console.log("extension_toolbar_popup=PASS");

  const web = await browser.newPage();
  watch(web, "web");
  await web.goto(`${origin}/library`);
  await web.waitForSelector("#auth-heading");
  const signin = new URL(web.url());
  if (signin.pathname !== "/signin" || signin.searchParams.get("next") !== "/library") {
    throw new Error(`expected redirect to /signin?next=/library, got ${web.url()}`);
  }
  const theme = await web.evaluate(() => document.documentElement.dataset.theme);
  if (theme !== "light" && theme !== "dark") throw new Error(`theme-init did not run: ${theme}`);
  const fontLoaded = await web.evaluate(async () => {
    await document.fonts.ready;
    return document.fonts.check('16px "Be Vietnam Pro"');
  });
  if (!fontLoaded) throw new Error("Be Vietnam Pro did not load");
  console.log("web_signin_redirect=PASS");

  if (errors.length) throw new Error(`runtime errors:\n${errors.join("\n")}`);
  console.log("FRONTEND_CHROME_SMOKE=PASS");
} finally {
  await browser.close();
  server.close();
  rmSync(userDataDir, { recursive: true, force: true });
}
