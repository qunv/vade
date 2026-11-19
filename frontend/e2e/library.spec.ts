import { expect, test } from "@playwright/test";
import { learnerWithWords } from "./helpers";

test("browse, search and open words; favorite, annotate and archive one", async ({ page, request }) => {
  await learnerWithWords(page, request, ["sturdy", "candid", "frugal"]);
  await page.goto("/library");
  await expect(page.getByText("3 words")).toBeVisible();

  await page.getByLabel("Search vocabulary").fill("cand");
  await expect(page).toHaveURL(/\/library\?q=cand$/);
  await expect(page.getByText("1 word", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: /candid/ }).click();
  await expect(page).toHaveURL(/\/library\/[0-9a-f-]+$/);
  await expect(page.getByRole("heading", { level: 1, name: "candid" })).toBeVisible();

  await page.getByRole("tab", { name: "Learning" }).click();
  await expect(page).toHaveURL(/\?tab=learning$/);
  await expect(page.getByText("Not studied yet")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("tab", { name: "Learning" })).toHaveAttribute("aria-selected", "true");

  await page.getByRole("tab", { name: "Word" }).click();
  await page.getByRole("button", { name: "Add favorite" }).click();
  await expect(page.getByRole("status").getByText("Favorite updated")).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove favorite" })).toBeVisible();

  // The capture already carries a personal meaning, so the memory section offers "Edit".
  // Click the <summary> itself: it carries the scroll margin that keeps it clear of the mobile bottom bar.
  await page
    .locator("summary")
    .filter({ hasText: /(Add|Edit) memory/ })
    .click();
  await page.getByLabel("Tags").fill("work, honesty");
  await page.getByRole("button", { name: "Save memory" }).click();
  await expect(page.getByRole("status").getByText("Memory saved")).toBeVisible();

  // Back returns to the filtered list it came from (after a reload the history state is gone).
  await page.goto("/library?q=cand");
  await page.getByRole("link", { name: /candid/ }).click();
  await page.getByRole("button", { name: "Back to library" }).click();
  await expect(page).toHaveURL(/\/library\?q=cand$/);

  await page.getByLabel("Search vocabulary").fill("");
  await page.getByRole("button", { name: "Favorites" }).click();
  await expect(page).toHaveURL(/state=favorites/);
  await expect(page.getByRole("link", { name: /candid/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /sturdy/ })).toBeHidden();

  await page.getByRole("link", { name: /candid/ }).click();
  await page.getByLabel("More word actions").click();
  await page.getByRole("button", { name: "Archive word" }).click();
  await expect(page.getByRole("status").getByText("Word archived")).toBeVisible();
  await page.goto("/library");
  await expect(page.getByText("2 words")).toBeVisible();
  await page.getByText("Filters").click();
  await page.getByRole("button", { name: "Archived" }).click();
  await expect(page.getByRole("link", { name: /candid/ })).toBeVisible();
});

test("practice on a word records unscored practice only", async ({ page, request }) => {
  await learnerWithWords(page, request, ["patient"]);
  await page.goto("/library");
  await page.getByRole("link", { name: /patient/ }).click();
  const reviews: string[] = [];
  page.on("request", (req) => {
    if (new URL(req.url()).pathname.startsWith("/v1/reviews")) reviews.push(req.url());
  });
  await page.getByRole("tab", { name: "Practice" }).click();
  await page.getByRole("button", { name: "Use in a sentence" }).click();
  await page.getByRole("textbox").fill("She waited, patient and calm, for the long meeting to end.");
  const recorded = page.waitForResponse((res) => res.url().endsWith("/v1/practice/events") && res.ok());
  await page.getByRole("button", { name: /check/i }).click();
  await page.getByRole("button", { name: /clear/i }).click();
  await recorded;
  expect(reviews).toEqual([]);
});
