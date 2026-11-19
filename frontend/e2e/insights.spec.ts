import { expect, test } from "@playwright/test";
import { learnerWithWords } from "./helpers";

test("progress shows the server plan for today", async ({ page, request }) => {
  await learnerWithWords(page, request, ["sturdy", "candid"]);
  await page.goto("/progress");
  await expect(page.getByRole("heading", { level: 1, name: "Know what’s next in your learning." })).toBeVisible();
  await expect(page.getByText("Day streak")).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(/\/progress$/);
});

test("mistakes groups missed practice and links back to it", async ({ page, request }) => {
  const { token } = await learnerWithWords(page, request, []);
  for (let i = 0; i < 2; i += 1) {
    const response = await request.post("/v1/practice/events", {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        domain: "GRAMMAR",
        activity: "MULTIPLE_CHOICE",
        target_key: "present-perfect",
        contrast_key: "past-simple",
        correct: false,
      },
    });
    expect(response.ok(), await response.text()).toBe(true);
  }
  await page.goto("/mistakes");
  await expect(page.getByRole("heading", { level: 1, name: "Learn from the patterns you miss." })).toBeVisible();
  const practice = page.getByRole("main").getByRole("link", { name: "Practice again" }).first();
  await expect(practice).toHaveAttribute("href", "/grammar?tab=practice");
});

test("settings saves study preferences and changes the password", async ({ page, request }) => {
  const { email, password } = await learnerWithWords(page, request, []);
  await page.goto("/settings");

  const newWords = page.getByLabel("New words per day");
  await newWords.fill("7");
  const saved = page.waitForResponse(
    (res) => res.url().endsWith("/v1/learning-preferences") && res.request().method() === "PATCH",
  );
  await page.getByRole("button", { name: "Save changes" }).click();
  expect((await saved).ok()).toBe(true);
  await page.reload();
  await expect(page.getByLabel("New words per day")).toHaveValue("7");

  const next = "e2e-pass-456";
  await page.getByLabel("Current password").fill(password);
  await page.getByLabel("New password", { exact: true }).fill(next);
  await page.getByLabel("Confirm password").fill(next);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Password changed successfully.").first()).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/signin$/);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(next);
  await page.locator("form").getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/home$/);
});
