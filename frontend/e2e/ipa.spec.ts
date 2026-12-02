import { expect, test } from "@playwright/test";
import { learnerWithWords } from "./helpers";

test("explore a sound, practise contrasts and listening without touching reviews", async ({ page, request }) => {
  await learnerWithWords(page, request, []);
  const reviews: string[] = [];
  page.on("request", (req) => {
    if (new URL(req.url()).pathname.startsWith("/v1/reviews")) reviews.push(req.url());
  });
  const practiceEvent = (domain: string) =>
    page.waitForResponse(
      (res) =>
        res.url().endsWith("/v1/practice/events") &&
        res.request().method() === "POST" &&
        (res.request().postDataJSON() as { domain?: string }).domain === domain,
    );

  await page.goto("/ipa");
  await expect(page.getByRole("heading", { level: 1, name: "IPA & pronunciation" })).toBeVisible();
  const sound = page.getByRole("button", { name: /^Open \/θ\// });
  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "true");

  const tabs = page.getByRole("tablist", { name: "IPA learning mode" });
  await tabs.getByRole("tab", { name: "Practice" }).click();
  await expect(page).toHaveURL(/\/ipa\?tab=practice$/);
  const pronunciation = practiceEvent("PRONUNCIATION");
  await page.locator('button[class*="choice"]:not([disabled])').first().click();
  expect((await pronunciation).ok()).toBe(true);

  await tabs.getByRole("tab", { name: "Listening lab" }).click();
  await expect(page).toHaveURL(/\/ipa\?tab=listening$/);
  const listening = practiceEvent("LISTENING");
  await page.locator('button[class*="labChoice"]:not([disabled])').first().click();
  const response = await listening;
  expect(response.request().postDataJSON()).toMatchObject({
    activity: "MINIMAL_PAIR",
    target_key: expect.stringMatching(/^pair:/),
  });

  expect(reviews).toEqual([]);
});
