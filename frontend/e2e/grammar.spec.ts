import { expect, test } from "@playwright/test";
import { learnerWithWords } from "./helpers";

test("browse a grammar group, read a lesson and practise it without touching reviews", async ({ page, request }) => {
  await learnerWithWords(page, request, []);
  const reviews: string[] = [];
  page.on("request", (req) => {
    if (new URL(req.url()).pathname.startsWith("/v1/reviews")) reviews.push(req.url());
  });

  await page.goto("/grammar");
  await expect(page.getByRole("heading", { level: 1, name: /Understand English grammar/ })).toBeVisible();

  // Index → group → topic, each a real URL.
  await page.locator('a[href^="/grammar/group/"]').first().click();
  await expect(page).toHaveURL(/\/grammar\/group\/[^/?]+$/);
  await page.locator("[data-grammar-topic]").first().click();
  await expect(page).toHaveURL(/\/grammar\/[^/?]+$/);
  const lessonUrl = page.url();

  // Deep links survive a reload.
  await page.reload();
  await expect(page).toHaveURL(lessonUrl);

  // A lesson without a curated drill says so instead of inventing one.
  await page
    .getByRole("tablist", { name: "Grammar learning mode" })
    .getByRole("tab", { name: "Adaptive practice" })
    .click();
  await expect(page).toHaveURL(/\?tab=practice$/);
  await expect(page.getByRole("link", { name: "Back to lesson" })).toBeVisible();

  // Practise a lesson that has a drill: an answer records an unscored practice event.
  await page.goto("/grammar/present-perfect?tab=practice");
  const recorded = page.waitForResponse(
    (res) => res.url().endsWith("/v1/practice/events") && res.request().method() === "POST",
  );
  await page.locator('button[class*="choice"]').first().click();
  const response = await recorded;
  expect(response.ok()).toBe(true);
  expect(response.request().postDataJSON()).toMatchObject({ domain: "GRAMMAR", activity: "MULTIPLE_CHOICE" });
  expect(reviews).toEqual([]);
});
