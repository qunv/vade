import { expect, type APIRequestContext, type Page } from "@playwright/test";

const password = "e2e-pass-123";

/** Creates an account with saved words through the API, then signs in through the UI. */
export async function learnerWithWords(page: Page, request: APIRequestContext, words: string[]) {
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
  return { email, password, token };
}

export const outboxSize = (page: Page) =>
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
