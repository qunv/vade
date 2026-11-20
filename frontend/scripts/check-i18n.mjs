// Static i18n gate: every literal key passed to t()/plural() exists in the English
// catalog (en and vi parity is checked by src/core/i18n/i18n.test.ts), and the
// extension metadata locales (_locales) have the same keys in en and vi.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const src = join(root, "src");
const failures = [];

const catalog = readFileSync(join(src, "core/i18n/locales/en.ts"), "utf8");
const known = new Set([...catalog.matchAll(/^\s+"([^"]+)":/gm)].map((match) => match[1]));

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const referenced = new Set();
const call = /\b(?:t|plural|i18n\.t|i18n\.plural)\(\s*["']([a-zA-Z][\w-]*(?:\.[\w-]+)+)["']/g;
for (const file of walk(src).filter((path) => /\.(ts|tsx)$/.test(path) && !/\.test\.tsx?$/.test(path))) {
  for (const match of readFileSync(file, "utf8").matchAll(call)) {
    referenced.add(match[1]);
    if (!known.has(match[1])) failures.push(`${relative(root, file)}: unknown i18n key ${match[1]}`);
  }
}

const metadata = (locale) =>
  Object.keys(JSON.parse(readFileSync(join(src, `extension/public/_locales/${locale}/messages.json`), "utf8"))).sort();
const enMeta = metadata("en");
const viMeta = metadata("vi");
if (enMeta.join("|") !== viMeta.join("|")) failures.push(`_locales key mismatch: en=[${enMeta}] vi=[${viMeta}]`);

if (failures.length) {
  console.error(failures.join("\n"));
  console.error("I18N_GATE=FAIL");
  process.exit(1);
}
console.log(
  `I18N_GATE=PASS catalog_keys=${known.size} referenced_keys=${referenced.size} metadata_keys=${enMeta.length}`,
);
