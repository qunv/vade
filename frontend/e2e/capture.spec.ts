import { expect, test, type Page } from "@playwright/test";
import { learnerWithWords } from "./helpers";

const captureOutboxSize = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const open = indexedDB.open("vade", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("kv");
        open.onsuccess = () => {
          const keys = open.result.transaction("kv", "readonly").objectStore("kv").getAllKeys();
          keys.onsuccess = () => resolve(keys.result.filter((key) => String(key).includes("captureOutbox:")).length);
        };
      }),
  );

async function saveWord(page: Page, text: string) {
  const dialog = page.getByRole("dialog", { name: "What is worth remembering?" });
  await dialog.getByLabel("Word or phrase").fill(text);
  await dialog.getByRole("button", { name: "Save word" }).click();
}

test("save a word from the Library and see it in Today", async ({ page, request }) => {
  await learnerWithWords(page, request, []);
  await page.goto("/library");
  await page.getByRole("button", { name: "Save word" }).click();
  await saveWord(page, "take off");
  await expect(page.getByRole("status").getByText("Vocabulary saved")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("link", { name: /take off/ })).toBeVisible();

  await page.goto("/home");
  await expect(page.getByRole("link", { name: /take off/ })).toBeVisible();
  // Saving never starts learning: the word waits as new.
  await expect(page.locator('[data-core-mode="new"]')).toBeVisible();
});

test("a word saved offline is kept and synced when back online", async ({ page, request, context }) => {
  await learnerWithWords(page, request, []);
  await page.goto("/library");
  await page.getByRole("button", { name: "Save word" }).click();
  await context.setOffline(true);
  await saveWord(page, "look up");
  await expect(page.getByRole("status").getByText("Saved locally; sync is pending")).toBeVisible();
  expect(await captureOutboxSize(page)).toBe(1);

  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => captureOutboxSize(page), { timeout: 10_000 }).toBe(0);
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("link", { name: /look up/ })).toBeVisible();
});
