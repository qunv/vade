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

test("keeps an unsent expression in the outbox and confirms it after a retry", async ({ page, request }) => {
  await learnerWithWords(page, request, []);
  await page.goto("/reading");
  const launcher = page.getByRole("button", { name: /View and save expressions/ });
  await launcher.click();
  const drawer = page.getByRole("dialog");
  const expression = drawer.getByRole("checkbox", { name: "Select central bank" });
  await expression.check();

  const captureRoute = "**/v1/vocabulary/captures";
  await page.route(captureRoute, (route) => route.abort("internetdisconnected"));
  await drawer.getByRole("button", { name: "Add 1 to Library" }).click();
  await expect(drawer.getByText("Waiting to sync", { exact: true })).toBeVisible();
  expect(
    await drawer.evaluate((dialog) => {
      return [...dialog.querySelectorAll<HTMLElement>("div")].every(
        (element) => element.scrollWidth <= element.clientWidth,
      );
    }),
  ).toBe(true);
  await expect(expression).toBeDisabled();
  await expect(drawer.getByRole("status")).not.toContainText("1 saved");

  await drawer.getByRole("button", { name: "Close" }).click();
  await launcher.click();
  await expect(drawer.getByText("Waiting to sync", { exact: true })).toBeVisible();
  await page.unroute(captureRoute);
  await drawer.getByRole("button", { name: "Sync now" }).click();
  await expect(drawer.getByRole("status")).toHaveText("1 saved");
  await expect(drawer.getByText("Waiting to sync", { exact: true })).toHaveCount(0);
  await expect(expression).toBeDisabled();
});
