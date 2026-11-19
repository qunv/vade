import { expect, test } from "@playwright/test";
import { learnerWithWords } from "./helpers";

// The E2E gate serves scripts/fixtures/reading/feed.xml as the only reading source.
test("read today's stories: best pick, topic filter, opened and read state", async ({ page, request, context }) => {
  await learnerWithWords(page, request, []);
  await page.goto("/reading");
  await expect(page.getByRole("heading", { level: 1, name: "Today’s Reading" })).toBeVisible({ timeout: 15_000 });

  // The best pick opens the original article in a new tab and is marked opened.
  const read = page.getByRole("link", { name: "Read article" });
  await expect(read).toHaveAttribute("href", /^https:\/\/news\.vade-e2e\.test\//);
  await expect(read).toHaveAttribute("rel", /noopener/);
  const [popup] = await Promise.all([context.waitForEvent("page"), read.click()]);
  await popup.close();
  await page.getByRole("button", { name: "Mark as read" }).first().click();
  await expect(page.getByText("That’s enough for today")).toBeVisible();

  // Reading state survives a reload within the same day.
  await page.reload();
  await expect(page.getByText("That’s enough for today")).toBeVisible();

  // Topic filter lives in the URL.
  const topics = page.getByRole("group", { name: /topic/i });
  const economy = topics.getByRole("button", { name: /Economy/ });
  await economy.click();
  await expect(page).toHaveURL(/\/reading\?topic=/);
  await expect(economy).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/Cycling lanes|cycling lanes/)).toBeHidden();
  await topics.getByRole("button", { name: /All topics/ }).click();
  await expect(page).toHaveURL(/\/reading$/);
});
