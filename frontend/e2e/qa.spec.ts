import { expect, test, type Page } from "@playwright/test";
import { EN_LOCALE } from "../src/core/i18n/locales/en";
import { learnerWithWords } from "./helpers";

// P4 parity QA: every route × light/dark × en/vi (× the desktop and mobile projects) renders a heading
// in the chosen language and theme, with no horizontal overflow, raw i18n keys or runtime errors.

const KEYS = Object.keys(EN_LOCALE.messages).filter((key) => key.includes("."));
const COMBOS = [
  { themeMode: "light", uiLocale: "en" },
  { themeMode: "dark", uiLocale: "en" },
  { themeMode: "light", uiLocale: "vi" },
  { themeMode: "dark", uiLocale: "vi" },
] as const;

async function setPreferences(page: Page, preferences: { themeMode: string; uiLocale: string }) {
  await page.evaluate((value) => {
    localStorage.setItem("vade.settings", JSON.stringify(value));
    localStorage.setItem("vade.theme", value.themeMode);
  }, preferences);
}

async function routes(page: Page) {
  await page.goto("/library");
  const detail = await page.locator('a[href^="/library/"]').first().getAttribute("href");
  expect(detail).toBeTruthy();
  return [
    "/home",
    "/reading",
    "/grammar",
    "/grammar/present-perfect",
    "/ipa",
    "/ipa?tab=listening",
    "/play",
    "/library",
    String(detail),
    "/progress",
    "/mistakes",
    "/settings",
    "/review",
  ];
}

async function auditPage(page: Page, path: string, label: string) {
  await page.goto(path);
  await expect(page.locator("h1, h2").first(), `${label}: heading`).toBeVisible();
  await page.waitForLoadState("networkidle");
  const audit = await page.evaluate((keys) => {
    const text = document.body.innerText;
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      leakedKeys: keys.filter((key) => text.includes(key)).slice(0, 5),
      // A closed disclosure is just its summary; extra height means a layout rule went missing.
      tallClosedDetails: [...document.querySelectorAll("details:not([open])")]
        .filter((element) => {
          const summary = element.querySelector("summary");
          const extra = element.getBoundingClientRect().height - (summary?.getBoundingClientRect().height ?? 0);
          return extra > 24;
        })
        .map((element) => (element.querySelector("summary")?.textContent ?? "").trim().slice(0, 40)),
      lang: document.documentElement.lang,
      theme: document.documentElement.dataset.theme,
    };
  }, KEYS);
  expect(audit.overflow, `${label}: horizontal overflow`).toBeLessThanOrEqual(0);
  expect(audit.leakedKeys, `${label}: raw i18n keys`).toEqual([]);
  expect(audit.tallClosedDetails, `${label}: closed details taller than their summary`).toEqual([]);
  return audit;
}

test("every route renders in each theme and language without overflow or leaked keys", async ({ page, request }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`${page.url()}: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) {
      errors.push(`${page.url()}: ${message.text()}`);
    }
  });

  const { token } = await learnerWithWords(page, request, ["sturdy", "candid", "brisk"]);
  const miss = await request.post("/v1/practice/events", {
    headers: { Authorization: `Bearer ${token}` },
    data: { domain: "GRAMMAR", activity: "MULTIPLE_CHOICE", target_key: "present-perfect", correct: false },
  });
  expect(miss.ok()).toBe(true);
  const paths = await routes(page);

  for (const combo of COMBOS) {
    await setPreferences(page, combo);
    for (const path of paths) {
      const label = `${path} [${combo.themeMode}/${combo.uiLocale}]`;
      const audit = await auditPage(page, path, label);
      expect(audit.lang, `${label}: lang`).toBe(combo.uiLocale);
      expect(audit.theme, `${label}: theme`).toBe(combo.themeMode);
    }
  }
  expect(errors).toEqual([]);
});

test("every route stays within 320px at 200% text", async ({ page, request, isMobile }) => {
  // Mobile emulation widens the layout viewport instead of overflowing, so measure on desktop.
  test.skip(isMobile, "measured in the desktop project");
  test.setTimeout(120_000);
  await learnerWithWords(page, request, ["sturdy", "candid"]);
  const paths = await routes(page);
  await page.setViewportSize({ width: 320, height: 700 });
  // A wide fallback font (what CI runners use) keeps min-content widths machine-independent.
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      document.documentElement.style.fontSize = "200%";
      const style = document.createElement("style");
      style.textContent = '* { font-family: "DejaVu Sans", Verdana, sans-serif !important; }';
      document.head.append(style);
    });
  });
  const failures: string[] = [];
  for (const path of paths) {
    await page.goto(path);
    await expect(page.locator("h1, h2").first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    const offenders = await page.evaluate(() => {
      if (document.documentElement.scrollWidth <= innerWidth) return [];
      const clipped = (element: Element) => {
        for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) {
          if (getComputedStyle(node).overflowX !== "visible") return true;
        }
        return false;
      };
      const wide = [...document.querySelectorAll("body *")].filter(
        (element) => element.getBoundingClientRect().right > innerWidth + 0.5 && !clipped(element),
      );
      // Report the innermost offenders: they are what forces the width.
      return wide
        .filter((element) => !wide.some((other) => other !== element && element.contains(other)))
        .filter(
          (element) =>
            !(
              element.parentElement &&
              element.getBoundingClientRect().width < element.parentElement.getBoundingClientRect().width - 1
            ) || element.getBoundingClientRect().width > innerWidth,
        )
        .sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)
        .slice(0, 6)
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return `${element.tagName.toLowerCase()}.${String(element.className).slice(0, 40)} "${(element.textContent ?? "").trim().slice(0, 30)}" w=${Math.round(rect.width)} r=${Math.round(rect.right)}`;
        });
    });
    if (offenders.length) failures.push(`${path}: ${offenders.join(", ")}`);
  }
  expect(failures).toEqual([]);
});
