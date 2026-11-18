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
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
});

const errors = [];
const watch = (page, label) => {
  page.on("pageerror", (error) => errors.push(`${label}: ${error.message}`));
  page.on("console", (message) => message.type() === "error" && errors.push(`${label}: ${message.text()}`));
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
  await popup.waitForSelector("main h1");
  await expectText(popup, "extension · v");
  console.log("extension_popup=PASS");

  const web = await browser.newPage();
  watch(web, "web");
  await web.goto(`${origin}/`);
  await web.waitForSelector("main h1");
  await expectText(web, "web · v");
  if (new URL(web.url()).pathname !== "/home") throw new Error(`expected redirect to /home, got ${web.url()}`);
  console.log("web_home=PASS");

  if (errors.length) throw new Error(`runtime errors:\n${errors.join("\n")}`);
  console.log("FRONTEND_CHROME_SMOKE=PASS");
} finally {
  await browser.close();
  server.close();
  rmSync(userDataDir, { recursive: true, force: true });
}
