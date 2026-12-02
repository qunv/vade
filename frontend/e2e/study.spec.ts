import { expect, test } from "@playwright/test";
import { learnerWithWords, outboxSize } from "./helpers";

test("learn new words from Today through to the session summary", async ({ page, request }) => {
  await learnerWithWords(page, request, ["sturdy", "candid"]);
  await expect(page.locator('[data-core-mode="new"]')).toBeVisible();
  await page.getByRole("button", { name: "Learn new words" }).click();
  await expect(page).toHaveURL(/\/review$/);

  for (let index = 0; index < 2; index += 1) {
    const prompt = page.locator("#study-prompt");
    await expect(prompt).toHaveText(/sturdy|candid/);
    await expect(prompt).toBeFocused();
    // New card: shown with its meaning first, then recalled.
    await expect(page.getByText(/nghĩa$/)).toBeVisible();
    await page.getByRole("button", { name: /Try to recall/i }).click();
    await expect(page.getByText(/nghĩa$/)).toBeHidden();
    await page.keyboard.press("Space");
    await expect(page.getByText(/nghĩa$/)).toBeFocused();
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

test("a card answered on another device reconciles instead of failing", async ({ page, request, browser }) => {
  const { email, password } = await learnerWithWords(page, request, ["steady"]);
  const other = await browser.newContext();
  const second = await other.newPage();
  try {
    await second.goto("/signin");
    await second.getByLabel("Email").fill(email);
    await second.getByLabel("Password").fill(password);
    await second.locator("form").getByRole("button", { name: "Sign in" }).click();
    await expect(second).toHaveURL(/\/home$/);

    // Both devices hold the same card at the same schedule version.
    for (const device of [page, second]) {
      await device.getByRole("button", { name: "Learn new words" }).click();
      await expect(device.locator("#study-prompt")).toHaveText("steady");
      await device.getByRole("button", { name: /Try to recall/i }).click();
      await device.keyboard.press("Space");
    }

    await page.keyboard.press("3");
    await expect(page.getByRole("heading", { level: 1, name: "Session complete" })).toBeVisible();

    // The stale answer takes the reconcile path: no error, nothing left queued.
    await second.keyboard.press("2");
    await expect(
      second.getByText("This card changed on another device; Vade reconciled the server schedule."),
    ).toBeVisible();
    await expect(second.getByRole("alert")).toHaveCount(0);
    await expect.poll(() => outboxSize(second), { timeout: 10_000 }).toBe(0);
  } finally {
    await other.close();
  }
});
