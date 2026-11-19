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
