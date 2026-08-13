import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EN_LOCALE } from "../extension/chrome/locales/en.js";
import { VI_LOCALE } from "../extension/chrome/locales/vi.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const ext = path.join(root, "extension", "chrome");
const en = EN_LOCALE.messages;
const vi = VI_LOCALE.messages;
const failures = [];

const enKeys = Object.keys(en).sort();
const viKeys = Object.keys(vi).sort();
for (const key of enKeys) if (!(key in vi)) failures.push(`missing vi runtime key: ${key}`);
for (const key of viKeys) if (!(key in en)) failures.push(`missing en runtime key: ${key}`);
for (const key of enKeys.filter((key) => key in vi)) {
  const enPlaceholders = placeholders(en[key]);
  const viPlaceholders = placeholders(vi[key]);
  if (enPlaceholders.join("|") !== viPlaceholders.join("|")) failures.push(`placeholder mismatch ${key}: en=[${enPlaceholders}] vi=[${viPlaceholders}]`);
}

const production = [
  "app.html", "app.js", "popup.html", "popup.js", "review.html", "review.js",
  "service-worker.js", "smart-capture.js",
  ...fs.readdirSync(path.join(ext, "lib")).filter((name) => name.endsWith(".js")).map((name) => `lib/${name}`)
];
const referenced = new Map();
for (const relative of production) {
  const text = fs.readFileSync(path.join(ext, relative), "utf8");
  const patterns = [
    /(?:^|[^\w.])(?:t|tp)\(\s*["']([^"']+)["']/gm,
    /\bi18n\.t\(\s*["']([^"']+)["']/gm,
    /data-i18n(?:-placeholder|-title|-aria-label)?=["']([^"']+)["']/g
  ];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const key = match[1];
      if (!referenced.has(key)) referenced.set(key, []);
      referenced.get(key).push(relative);
    }
  }
}
for (const [key, files] of referenced) {
  if (!(key in en)) failures.push(`referenced runtime key missing from English catalog: ${key} (${[...new Set(files)].join(", ")})`);
}

const metadata = Object.fromEntries(["en", "vi"].map((locale) => [locale, JSON.parse(fs.readFileSync(path.join(ext, "_locales", locale, "messages.json"), "utf8"))]));
const enMeta = Object.keys(metadata.en).sort();
const viMeta = Object.keys(metadata.vi).sort();
for (const key of enMeta) if (!(key in metadata.vi)) failures.push(`missing vi Chrome metadata key: ${key}`);
for (const key of viMeta) if (!(key in metadata.en)) failures.push(`missing en Chrome metadata key: ${key}`);
const manifest = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));
if (manifest.default_locale !== "en") failures.push(`manifest default_locale must be en, got ${manifest.default_locale}`);
for (const value of [manifest.name, manifest.description, manifest.action?.default_title]) {
  const match = /^__MSG_(.+)__$/u.exec(String(value || ""));
  if (!match) failures.push(`manifest metadata is not localized: ${value}`);
  else if (!(match[1] in metadata.en) || !(match[1] in metadata.vi)) failures.push(`manifest references missing metadata key: ${match[1]}`);
}

const allowedStaticText = new Set(["Vade", "English", "Vietnamese", "English · US", "English · UK", "H", "Space", "http://localhost:18081", "en", "vi"]);
for (const relative of ["app.html", "popup.html", "review.html"]) checkHTML(path.join(ext, relative), relative);

const directUiPatterns = [
  { name: "text assignment", regex: /\b(?:textContent|innerText)\s*=\s*(["'])([^"'\n]*[A-Za-z][^"'\n]*)\1/g },
  { name: "toast literal", regex: /\b(?:showToast|showMessage)\(\s*(["'])([^"'\n]*[A-Za-z][^"'\n]*)\1/g },
  { name: "ApiError literal", regex: /new ApiError\(\s*(["'])([^"'\n]*[A-Za-z][^"'\n]*)\1/g }
];
const allowedDirectUi = new Set(["Vade"]);
for (const relative of production.filter((name) => name.endsWith(".js") && name !== "lib/i18n.js")) {
  const text = fs.readFileSync(path.join(ext, relative), "utf8");
  for (const { name, regex } of directUiPatterns) {
    for (const match of text.matchAll(regex)) {
      const literal = match[2].trim();
      if (!allowedDirectUi.has(literal)) failures.push(`${relative}: untranslated ${name}: ${JSON.stringify(literal)}`);
    }
  }
}

if (failures.length) {
  console.error("I18N_GATE=FAIL");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(`I18N_GATE=PASS runtime_keys=${enKeys.length} referenced_keys=${referenced.size} metadata_keys=${enMeta.length} locales=en,vi`);

function placeholders(entry) {
  const texts = typeof entry === "string" ? [entry] : Object.values(entry || {}).filter((value) => typeof value === "string");
  return [...new Set(texts.flatMap((text) => [...text.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((match) => match[1])))].sort();
}

function checkHTML(filename, relative) {
  const input = fs.readFileSync(filename, "utf8");
  const stack = [];
  const voidTags = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr", "use"]);
  for (const token of input.match(/<[^>]+>|[^<]+/g) || []) {
    if (token.startsWith("<!--") || token.toLowerCase().startsWith("<!doctype")) continue;
    if (token.startsWith("</")) {
      const name = token.slice(2).match(/^\s*([\w-]+)/)?.[1]?.toLowerCase();
      while (stack.length) if (stack.pop().name === name) break;
      continue;
    }
    if (token.startsWith("<")) {
      const name = token.slice(1).match(/^\s*([\w-]+)/)?.[1]?.toLowerCase();
      if (!name) continue;
      const attrs = parseAttrs(token);
      for (const [attr, i18nAttr] of [["placeholder", "data-i18n-placeholder"], ["title", "data-i18n-title"], ["aria-label", "data-i18n-aria-label"]]) {
        if (attrs.has(attr) && /[A-Za-zÀ-ỹ]/u.test(attrs.get(attr)) && !attrs.has(i18nAttr) && !allowedStaticText.has(attrs.get(attr))) failures.push(`${relative}: untranslated ${attr}: ${JSON.stringify(attrs.get(attr))}`);
      }
      if (!token.endsWith("/>") && !voidTags.has(name)) stack.push({ name, attrs });
      continue;
    }
    const text = token.replace(/\s+/g, " ").trim();
    if (!text || !/[A-Za-zÀ-ỹ]/u.test(text) || allowedStaticText.has(text)) continue;
    const current = stack.at(-1);
    if (!current?.attrs.has("data-i18n")) failures.push(`${relative}: untranslated static text: ${JSON.stringify(text)}`);
  }
}

function parseAttrs(tag) {
  const attrs = new Map();
  for (const match of tag.matchAll(/([:\w-]+)(?:\s*=\s*(["'])(.*?)\2)?/g)) attrs.set(match[1].toLowerCase(), match[3] ?? "");
  return attrs;
}
