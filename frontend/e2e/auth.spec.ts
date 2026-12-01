import { expect, test, type Page } from "@playwright/test";

const password = "e2e-pass-123";
const uniqueEmail = (label: string) =>
  `web-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;

async function signUpAndSignIn(page: Page, email: string) {
  await page.goto("/signup");
  await page.getByLabel("Your name").fill("E2E Learner");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).first().click();
  await expect(page).toHaveURL(/\/signin$/);
  await expect(page.getByLabel("Email")).toHaveValue(email);
  await page.getByLabel("Password").fill(password);
  await page.locator("form").getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/home$/);
}

test("sign up, sign in, keep the session across reloads, sign out", async ({ page, context }) => {
  // Script/CSP errors fail the test. Failed resource loads are judged by their
  // response instead: 401s are expected while signed out, and Today's reading
  // suggestions are optional (the disposable runtime has no feed access → 503).
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && !message.text().startsWith("Failed to load resource"))
      consoleErrors.push(message.text());
  });
  page.on("response", (response) => {
    const path = new URL(response.url()).pathname;
    if (response.status() >= 500 && !path.startsWith("/v1/reading/"))
      consoleErrors.push(`${response.status()} ${path}`);
    if (response.status() === 404) consoleErrors.push(`404 ${path}`);
  });

  await page.goto("/library");
  await expect(page).toHaveURL(/\/signin\?next=%2Flibrary$/);

  const email = uniqueEmail("flow");
  await signUpAndSignIn(page, email);
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.locator("[data-core-mode]")).toBeVisible();

  // The refresh token is an HttpOnly cookie that page scripts cannot read.
  const [cookie] = (await context.cookies()).filter((c) => c.name === "vade_rt");
  expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "Strict", path: "/v1/auth/web" });
  expect(await page.evaluate(() => document.cookie)).not.toContain("vade_rt");
  expect(await page.evaluate(() => JSON.stringify(window.localStorage))).not.toMatch(/token|vade_rt/i);

  await page.goto("/library?sort=alpha");
  await page.reload();
  await expect(page).toHaveURL(/\/library\?sort=alpha$/);
  await expect(page.getByRole("heading", { level: 1, name: "Your vocabulary" })).toBeVisible();

  await page.goto("/settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/signin$/);
  await page.goto("/home");
  await expect(page).toHaveURL(/\/signin\?next=%2Fhome$/);
  expect(consoleErrors).toEqual([]);
});

test("tabs refreshing at the same time stay signed in", async ({ page, context }) => {
  await signUpAndSignIn(page, uniqueEmail("tabs"));
  await expect(page).toHaveURL(/\/home$/);

  // Every load refreshes with the rotating cookie. Without the cross-tab lock the
  // server would see the same refresh token twice and revoke the session.
  const tabs = await Promise.all([context.newPage(), context.newPage(), context.newPage()]);
  await Promise.all(tabs.map((tab) => tab.goto("/library")));
  for (const tab of tabs) {
    await expect(tab.getByRole("heading", { level: 1, name: "Your vocabulary" })).toBeVisible();
  }
  await page.reload();
  await expect(page.locator("[data-core-mode]")).toBeVisible();
});

test("language and theme preferences apply and persist", async ({ page }) => {
  await signUpAndSignIn(page, uniqueEmail("prefs"));
  await page.goto("/settings");
  await page
    .locator("label")
    .filter({ has: page.getByRole("radio", { name: /Dark/ }) })
    .click();
  await expect(page.getByRole("radio", { name: /Dark/ })).toBeChecked();
  await page.getByRole("combobox", { name: "App language" }).selectOption("vi");
  await expect(page.getByRole("heading", { level: 1, name: "Cài đặt" })).toBeVisible();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
});

test("a bad handoff link explains itself and offers sign-in", async ({ page }) => {
  await page.goto("/auth/handoff#code=not-a-real-code&next=%2Fgrammar");
  await expect(page.getByRole("alert")).toContainText("expired");
  expect(new URL(page.url()).hash).toBe("");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/signin\?next=%2Fgrammar$/);
});

test("SSO callback distinguishes verification failures from user cancellation", async ({ page }) => {
  await page.goto("/auth/sso/callback#error=authentication_failed");
  await expect(page.getByRole("alert")).toContainText("Sign-in verification failed");
  expect(new URL(page.url()).hash).toBe("");

  await page.goto("/auth/sso/callback?test=cancellation#error=authorization_cancelled");
  await expect(page.getByRole("alert")).toContainText("SSO was cancelled");

  await page.goto("/auth/sso/callback?test=linking#error=account_link_failed");
  await expect(page.getByRole("alert")).toContainText("Vade could not link this account");
});
