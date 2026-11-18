// Static contract checks on the built output (run after `npm run build`).
// Fails if a build violates MV3 or the web CSP: inline/remote scripts,
// dynamic code execution, dynamic import() in the service worker, or an
// ES-module content script.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const failures = [];
const fail = (message) => failures.push(message);

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

function checkHtml(dir) {
  for (const file of walk(dir).filter((f) => f.endsWith(".html"))) {
    const html = readFileSync(file, "utf8");
    for (const tag of html.match(/<script\b[^>]*>/gi) ?? []) {
      if (!/\bsrc=/.test(tag)) fail(`${relative(root, file)}: inline <script> is forbidden`);
      if (/\bsrc=["']?(https?:)?\/\//i.test(tag)) fail(`${relative(root, file)}: remote <script> is forbidden`);
    }
    if (/\son[a-z]+=/i.test(html)) fail(`${relative(root, file)}: inline event handler attribute`);
  }
}

function checkJs(dir) {
  for (const file of walk(dir).filter((f) => f.endsWith(".js"))) {
    const js = readFileSync(file, "utf8");
    if (/\beval\s*\(|new\s+Function\s*\(/.test(js)) fail(`${relative(root, file)}: dynamic code execution`);
  }
}

const web = join(root, "dist/web");
const ext = join(root, "dist/extension");
for (const dir of [web, ext]) if (!existsSync(dir)) fail(`${relative(root, dir)} missing; run npm run build`);

if (failures.length === 0) {
  checkHtml(web);
  checkJs(web);
  if (!existsSync(join(web, "index.html"))) fail("dist/web/index.html missing");

  checkHtml(ext);
  checkJs(ext);
  const manifest = JSON.parse(readFileSync(join(ext, "manifest.json"), "utf8"));
  if (manifest.manifest_version !== 3) fail("manifest_version must be 3");
  if (manifest.background?.type !== "module") fail("service worker must be an ES module");
  const perms = new Set(manifest.permissions ?? []);
  if (perms.has("tabs")) fail("the tabs permission is not allowed");
  for (const key of ["host_permissions", "optional_host_permissions"]) {
    if ((manifest[key] ?? []).includes("<all_urls>")) fail(`${key} must not include <all_urls>`);
  }
  for (const ref of [manifest.background?.service_worker, manifest.action?.default_popup]) {
    if (!ref || !existsSync(join(ext, ref))) fail(`manifest references missing file: ${ref}`);
  }

  const worker = readFileSync(join(ext, "service-worker.js"), "utf8");
  if (/\bimport\s*\(/.test(worker)) fail("service-worker.js: dynamic import() is not supported in MV3 workers");
  if (/\b(document|window)\./.test(worker)) fail("service-worker.js: references DOM globals");

  const content = join(ext, "smart-capture.js");
  if (!existsSync(content)) fail("smart-capture.js missing");
  else if (/^\s*(import|export)\b/m.test(readFileSync(content, "utf8"))) {
    fail("smart-capture.js: content scripts must be a classic script, not an ES module");
  }
}

if (failures.length) {
  console.error(failures.map((f) => `✗ ${f}`).join("\n"));
  process.exit(1);
}
console.log("frontend build contract: ok");
