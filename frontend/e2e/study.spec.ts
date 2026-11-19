import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const password = "e2e-pass-123";

/** Creates an account with saved words through the API, then signs in through the UI. */
async function learnerWithWords(page: Page, request: APIRequestContext, words: string[]) {
  const email = `study-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  expect((await request.post("/v1/auth/signup", { data: { display_name: "Study E2E", email, password } })).ok()).toBe(
    true,
  );
  const signin = await request.post("/v1/auth/signin", { data: { email, password } });
  const token = ((await signin.json()) as { data: { access_token: string } }).data.access_token;
  for (const [index, word] of words.entries()) {
    const response = await request.post("/v1/vocabulary/captures", {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        client_capture_id: crypto.randomUUID(),
        source_language: "en",
        translation_language: "vi",
        item_type: "WORD",
        text: word,
        custom_meaning: `${word} nghĩa`,
        source_type: "WEB",
        context_sentence: `The word ${word} appears here.`,
        captured_at: new Date(Date.now() - index * 1000).toISOString(),
      },
    });
    expect(response.ok(), await response.text()).toBe(true);
  }
  await page.goto("/signin");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.locator("form").getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/home$/);
}

const outboxSize = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const open = indexedDB.open("vade", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("kv");
        open.onsuccess = () => {
          const keys = open.result.transaction("kv", "readonly").objectStore("kv").getAllKeys();
          keys.onsuccess = () => resolve(keys.result.filter((key) => String(key).includes("reviewOutbox:")).length);
        };
      }),
  );

test("learn new words from Today through to the session summary", async ({ page, request }) => {
  await learnerWithWords(page, request, ["sturdy", "candid"]);
  await expect(page.locator('[data-core-mode="new"]')).toBeVisible();
  await page.getByRole("button", { name: "Learn new words" }).click();
  await expect(page).toHaveURL(/\/review$/);

  for (let index = 0; index < 2; index += 1) {
    const prompt = page.locator("#study-prompt");
    await expect(prompt).toHaveText(/sturdy|candid/);
    // New card: shown with its meaning first, then recalled.
    await expect(page.getByText(/nghĩa$/)).toBeVisible();
    await page.getByRole("button", { name: /Try to recall/i }).click();
    await expect(page.getByText(/nghĩa$/)).toBeHidden();
    await page.keyboard.press("Space");
    await expect(page.getByText(/nghĩa$/)).toBeVisible();
    await expect(page.getByRole("button", { name: /Good/ })).toContainText(/in \d+/);
    await page.keyboard.press("3");
    if (index === 0) await expect(page.getByRole("status").filter({ hasText: /Next review/ })).toBeVisible();
  }

  await expect(page.getByRole("heading", { level: 1, name: "Session complete" })).toBeVisible();
  await page.getByRole("button", { name: "Back to today" }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.locator("[data-core-mode]")).not.toHaveAttribute("data-core-mode", "new");
});

test("an answer given offline is kept and synced when back online", async ({ page, request, context }) => {
  await learnerWithWords(page, request, ["patient"]);
  await page.getByRole("button", { name: "Learn new words" }).click();
  await expect(page.locator("#study-prompt")).toHaveText("patient");
  await page.getByRole("button", { name: /Try to recall/i }).click();
  await page.keyboard.press("Space");

  await context.setOffline(true);
  await page.keyboard.press("3");
  await expect(page.getByRole("heading", { level: 1, name: "Session complete" })).toBeVisible();
  expect(await outboxSize(page)).toBe(1);

  await context.setOffline(false);
  await page.getByRole("button", { name: "Back to today" }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect.poll(() => outboxSize(page), { timeout: 10_000 }).toBe(0);
});
