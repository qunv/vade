import { expect, test, type Page } from "@playwright/test";
import { learnerWithWords, outboxSize } from "./helpers";

async function litPixels(page: Page) {
  return page.locator("[data-still] > canvas").evaluate((node) => {
    const canvas = node as HTMLCanvasElement;
    const pixels = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data;
    if (!pixels) return 0;
    let lit = 0;
    for (let i = 3; i < pixels.length; i += 4) if ((pixels[i] ?? 0) > 12) lit++;
    return lit;
  });
}

test("Orbit uses the desktop content pane with the sidebar still visible", async ({ page, request, isMobile }) => {
  test.skip(isMobile, "the sidebar is a desktop layout");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await learnerWithWords(page, request, []);
  await page.goto("/play");
  await page.getByRole("button", { name: "Quick play" }).click();

  const sidebar = page.getByRole("complementary");
  const input = page.getByRole("textbox", { name: "Type the English word" });
  await expect(sidebar).toBeVisible();
  await expect(input).toBeFocused();
  await expect(input).toHaveCSS("clip-path", "inset(50%)");
  const arenaFrame = page
    .getByRole("region", { name: "Wave", exact: true })
    .locator("div")
    .filter({ has: input })
    .first();
  await expect(arenaFrame).toHaveCSS("outline-width", "2px");
  await page.getByRole("button", { name: "Pause", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Flight paused" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Full screen", exact: true })).toBeVisible();
  const side = await sidebar.boundingBox();
  const arena = await page.locator("[data-still]").boundingBox();
  if (!side || !arena) throw new Error("Expected sidebar and arena to be visible");
  expect(arena.x - (side.x + side.width)).toBeLessThanOrEqual(32);
  expect(arena.x + arena.width).toBeGreaterThan(1408);
  expect(arena.y + arena.height).toBeGreaterThan(868);
});

test("Play to learn opens in the app and can return from full screen without restarting", async ({
  page,
  request,
  isMobile,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await learnerWithWords(page, request, []);
  const nav = page.getByRole("navigation", { name: "Primary navigation" });
  const utilities = page.getByRole("navigation", { name: "More navigation" });
  const menu = page.locator('summary[aria-label="More navigation"]');
  if (isMobile) {
    await expect(nav.getByRole("link")).toHaveCount(5);
    await menu.click();
  }
  const play = (isMobile ? utilities : nav).getByRole("link", { name: "Play to learn", exact: true });
  await play.click();
  await expect(page).toHaveURL(/\/play$/);
  if (isMobile) await menu.click();
  await expect(play).toHaveAttribute("aria-current", "page");
  if (isMobile) {
    await play.press("Escape");
    await expect(menu).toBeFocused();
  }
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Vade Orbit" })).toBeVisible();
  if (!isMobile) {
    const sidebar = await nav.boundingBox();
    const content = await main.boundingBox();
    if (!sidebar || !content) throw new Error("Expected both the sidebar and the game content to be visible");
    expect(content.x).toBeGreaterThan(sidebar.x + sidebar.width);
  }

  const enter = main.getByRole("button", { name: "Full screen", exact: true });
  await expect(enter).toHaveCount(0);
  await main.getByRole("button", { name: "Quick play" }).click();
  await enter.click();
  const exit = main.getByRole("button", { name: "Exit full screen", exact: true });
  await expect(exit).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  await expect(nav).toBeHidden();
  const input = main.getByRole("textbox", { name: "Type the English word" });
  await input.press("b");
  await exit.click();
  await expect(nav).toBeVisible();
  await expect(input).toHaveValue("b");
  await expect(input).toBeFocused();
  if (isMobile) {
    await expect(input).toHaveCSS("clip-path", "none");
    await expect(input).toBeInViewport();
  }
  await page.keyboard.press("o");
  await expect(input).toHaveValue("bo");

  await enter.click();
  await expect(exit).toBeVisible();
  await main.getByRole("button", { name: "Finish wave" }).click();
  await expect(main.getByRole("heading", { name: /Training complete/ })).toBeVisible();
  await expect(nav).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
  await expect(enter.or(exit)).toHaveCount(0);
});

test("Orbit fills the app when the browser denies native full screen", async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    HTMLElement.prototype.requestFullscreen = () => Promise.reject(new Error("Fullscreen denied"));
  });
  await learnerWithWords(page, request, []);
  await page.goto("/play");
  const nav = page.getByRole("navigation", { name: "Primary navigation" });
  await page.getByRole("button", { name: "Quick play" }).click();
  await page.getByRole("button", { name: "Full screen", exact: true }).click();
  await expect(page.getByRole("button", { name: "Exit full screen" })).toBeVisible();
  await expect(nav).toBeHidden();
  const input = page.getByRole("textbox", { name: "Type the English word" });
  await input.pressSequentially("bo");
  await input.press("Escape");
  await expect(nav).toBeVisible();
  await expect(input).toHaveValue("bo");
  await expect(input).toBeFocused();
  await page.getByRole("button", { name: "Full screen", exact: true }).click();
  await expect(nav).toBeHidden();
  await page.getByRole("button", { name: "Finish wave" }).click();
  await expect(nav).toBeVisible();
  await expect(page.getByRole("button", { name: /full screen/i })).toHaveCount(0);
});

test("Orbit keeps the Vietnamese controls readable at 320px and 200% text", async ({ page, request, isMobile }) => {
  test.skip(isMobile, "measured in the desktop project");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await learnerWithWords(page, request, []);
  await page.evaluate(() => localStorage.setItem("vade.settings", JSON.stringify({ uiLocale: "vi" })));
  await page.setViewportSize({ width: 320, height: 667 });
  await page.goto("/play");
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  const quick = page.getByRole("button", { name: "Chơi thử", exact: true });
  await expect(quick).toBeVisible();
  const width = () => page.evaluate(() => document.documentElement.scrollWidth);
  expect(await width()).toBe(320);
  await quick.click();
  const input = page.getByRole("textbox", { name: "Gõ từ tiếng Anh", exact: true });
  await expect(input).toBeFocused();
  expect(await width()).toBe(320);
});

test("Vade Orbit practises a newly saved word without a meaning rating", async ({ page, request, isMobile }) => {
  const { token } = await learnerWithWords(page, request, []);
  const capture = await request.post("/v1/vocabulary/captures", {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      client_capture_id: crypto.randomUUID(),
      source_language: "en",
      translation_language: "vi",
      item_type: "WORD",
      text: "brave",
      custom_meaning: "dũng cảm",
      source_type: "WEB",
      captured_at: new Date().toISOString(),
    },
  });
  expect(capture.ok(), await capture.text()).toBe(true);
  const reviews: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/answer")) reviews.push(r.url());
  });
  await page.getByRole("link", { name: "Review with Vade Orbit" }).click();
  if (isMobile) {
    await expect(page.getByRole("button", { name: "Quick play" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Open flashcards" })).toHaveAttribute("href", "/review");
    return;
  }
  await expect(page.getByText("2 targets in this wave")).toBeVisible();
  await expect(page.getByText("1 new word to assess")).toBeVisible();
  await page.getByRole("button", { name: "Take off" }).click();
  const input = page.getByRole("textbox", { name: "Type the English word" });
  const cloud = page.locator('[data-contact][data-active="true"]');
  await expect
    .poll(() => cloud.evaluate((el) => Number.parseFloat(el.style.getPropertyValue("--drop"))))
    .toBeGreaterThan(0);
  await input.press("Tab");
  await expect(page.getByRole("button", { name: "↑ Hint" })).toBeFocused();
  await page.locator("[data-still]").click({ position: { x: 18, y: 18 } });
  await expect(input).toBeFocused();
  const sound = page.getByRole("button", { name: "Sound", exact: true });
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  await expect(input).toBeFocused();
  await input.pressSequentially("bra");
  await expect.poll(() => litPixels(page)).toBeGreaterThan(30);
  await input.pressSequentially("ve");
  await expect.poll(() => litPixels(page)).toBeGreaterThan(80);
  await expect(page.getByText("100 points", { exact: false }).first()).toBeVisible();
  await expect(input).toHaveValue("");
  await expect.poll(() => litPixels(page)).toBe(0);
  await input.pressSequentially("br");
  await expect(input).toHaveValue("br");
  await page.reload();
  await page.getByRole("button", { name: "Resume flight" }).click();
  await expect(input).toHaveValue("br");
  await input.pressSequentially("ave");
  await expect(page.getByRole("heading", { name: "Wave results" })).toBeVisible();
  const practice = page.waitForResponse(
    (r) => r.url().endsWith("/v1/practice/events") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Save wave" }).click();
  const response = await practice;
  expect(response.ok()).toBe(true);
  expect(response.request().postDataJSON()).toMatchObject({
    domain: "VOCABULARY",
    target_key: "recall:brave",
    correct: true,
  });
  await expect(page.getByText("Scheduled reviews saved: 0")).toBeVisible();
  expect(reviews).toEqual([]);
});

test("Orbit starts a new word's review schedule when the learner recalls its meaning and saves", async ({
  page,
  request,
  isMobile,
}) => {
  test.skip(isMobile, "Scheduled flights are available on the desktop game");
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { token } = await learnerWithWords(page, request, []);
  const headers = { Authorization: `Bearer ${token}` };
  const capture = await request.post("/v1/vocabulary/captures", {
    headers,
    data: {
      client_capture_id: crypto.randomUUID(),
      source_language: "en",
      translation_language: "vi",
      item_type: "WORD",
      text: "patient",
      custom_meaning: "kiên nhẫn",
      source_type: "WEB",
      captured_at: new Date().toISOString(),
    },
  });
  expect(capture.ok(), await capture.text()).toBe(true);
  const before = await request.get("/v1/library", { headers });
  expect(before.ok()).toBe(true);
  const [word] = (await before.json()).data.items as {
    id: string;
    learning_state: string;
    introduced_at: string | null;
  }[];
  expect(word?.learning_state).toBe("NEW");
  if (!word) throw new Error("Expected a newly saved word in Library");

  await page.goto("/play");
  await expect(page.getByText("1 new word to assess")).toBeVisible();
  await page.getByRole("button", { name: "Take off" }).click();
  const input = page.getByRole("textbox", { name: "Type the English word" });
  await input.pressSequentially("patient");
  await expect(input).toHaveValue("");
  await input.pressSequentially("patient");
  await expect(page.getByRole("heading", { name: "Wave results" })).toBeVisible();
  await expect(page.getByText("kiên nhẫn", { exact: true })).toBeHidden();

  await page.getByRole("button", { name: "Show meaning" }).click();
  await expect(page.getByText("kiên nhẫn", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "I remembered the meaning" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "I remembered the meaning" })).toHaveAttribute("aria-pressed", "true");

  const answer = page.waitForResponse((response) => response.url().endsWith("/answer") && response.ok());
  await page.getByRole("button", { name: "Save wave" }).click();
  expect((await answer).request().postDataJSON()).toMatchObject({
    rating: 3,
    response_data: { mode: "game", prompt_kind: "first-meaning-recall", self_assessed: true },
  });
  await expect(page.getByText("Scheduled reviews saved: 1 · New words included: 1")).toBeVisible();
  const after = await request.get("/v1/library", { headers });
  expect(after.ok()).toBe(true);
  const [studied] = (await after.json()).data.items as (typeof word)[];
  expect(studied?.id).toBe(word.id);
  expect(studied?.learning_state).not.toBe("NEW");
  expect(studied?.introduced_at).toBeTruthy();
  const home = await request.get("/v1/home", { headers });
  expect((await home.json()).data.introduced_today).toBe(1);
  await page.goto("/library");
  await page.getByRole("link", { name: /patient/ }).click();
  await page.getByRole("tab", { name: "Learning" }).click();
  await expect(page.getByText(/next review/i).first()).toBeVisible();
  await expect(page.getByText("Not studied yet")).toBeHidden();
});

test("Vade Orbit preserves a hint across reload and syncs a rated card after reconnect", async ({
  page,
  context,
  request,
  isMobile,
}) => {
  test.skip(isMobile, "Vade Orbit review requires a keyboard");
  const { token } = await learnerWithWords(page, request, []);
  const headers = { Authorization: `Bearer ${token}` };
  const capture = await request.post("/v1/vocabulary/captures", {
    headers,
    data: {
      client_capture_id: crypto.randomUUID(),
      source_language: "en",
      translation_language: "vi",
      item_type: "WORD",
      text: "ember",
      custom_meaning: "than hồng",
      source_type: "WEB",
      captured_at: new Date(Date.now() - 365 * 86_400_000).toISOString(),
    },
  });
  expect(capture.ok(), await capture.text()).toBe(true);
  const captured = (await capture.json()).data as { card_id: string; schedule_version: number };
  async function answer(card: { card_id: string; schedule_version: number }, reviewedAt: string, rating: number) {
    const response = await request.post(`/v1/reviews/${card.card_id}/answer`, {
      headers,
      data: {
        client_review_id: crypto.randomUUID(),
        schedule_version: card.schedule_version,
        reviewed_at: reviewedAt,
        rating,
      },
    });
    expect(response.ok(), await response.text()).toBe(true);
    return (await response.json()).data as { card_id: string; schedule_version: number; due_at: string };
  }
  // Introduce the forward card and advance its history until Vade unlocks productive recall.
  const first = await answer(captured, new Date(Date.now() - 360 * 86_400_000).toISOString(), 3);
  const second = await answer(first, first.due_at, 3);
  await answer(second, second.due_at, 4);
  const queue = await request.get("/v1/study/queue?limit=30", { headers });
  expect(queue.ok()).toBe(true);
  const productive = ((await queue.json()).data.items as Array<typeof captured & { card_type: string }>).find(
    (card) => card.card_type === "RECALL_TERM",
  );
  if (!productive) throw new Error("A RECALL_TERM card did not unlock");
  const introduced = await answer(productive, new Date(Date.now() - 7 * 86_400_000).toISOString(), 3);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("link", { name: "Review with Vade Orbit" }).click();
  await expect(page.getByText(/1 review due/)).toBeVisible();
  await page.getByRole("button", { name: "Take off" }).click();
  const input = page.getByRole("textbox", { name: "Type the English word" });
  const sky = page.locator("[data-still]");
  await expect(sky).toHaveAttribute("data-still", "true");
  expect(await sky.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
  await input.press("ArrowUp");
  await expect(page.getByText(/Starts with e/)).toHaveCount(1);
  await page.reload();
  await page.getByRole("button", { name: "Resume flight" }).click();
  await expect(page.getByText(/Starts with e/)).toHaveCount(1);
  await input.pressSequentially("ember");
  await page.getByRole("button", { name: "Pause" }).click();
  await page.getByRole("region", { name: "Flight paused" }).getByRole("button", { name: "Finish wave" }).click();
  await expect(page.getByRole("heading", { name: "Wave results" })).toBeVisible();

  await context.setOffline(true);
  await page.getByRole("button", { name: "Save wave" }).click();
  await expect(page.getByText("Reviews queued when saved: 1")).toBeVisible();
  expect(await outboxSize(page)).toBe(1);

  const result = page.waitForResponse((res) => res.ok() && res.url().endsWith(`/${introduced.card_id}/answer`));
  await context.setOffline(false);
  const saved = await result;
  expect(saved.request().postDataJSON()).toMatchObject({
    rating: 2,
    schedule_version: introduced.schedule_version,
    response_data: { mode: "game", hint_level: 1 },
  });
  expect((await saved.json()).data.schedule_version).toBe(introduced.schedule_version + 1);
  await expect.poll(() => outboxSize(page)).toBe(0);
});

test("Rapid fire ricochets on a wrong letter and freezes the scenery on pause", async ({ page, request, isMobile }) => {
  test.skip(isMobile, "Flight requires a physical keyboard");
  const { token } = await learnerWithWords(page, request, []);
  const capture = await request.post("/v1/vocabulary/captures", {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      client_capture_id: crypto.randomUUID(),
      source_language: "en",
      translation_language: "vi",
      item_type: "WORD",
      text: "horizon",
      custom_meaning: "đường chân trời",
      source_type: "WEB",
      captured_at: new Date().toISOString(),
    },
  });
  expect(capture.ok()).toBe(true);
  await page.getByRole("link", { name: "Review with Vade Orbit" }).click();
  await page.getByRole("button", { name: "Take off" }).click();
  const input = page.getByRole("textbox", { name: "Type the English word" });
  await input.pressSequentially("hz");
  await expect(input).toHaveValue("h");
  await expect.poll(() => litPixels(page)).toBeGreaterThan(30);
  await expect(page.getByText("Wrong letter: z", { exact: true })).toBeVisible();
  await input.press("Escape");
  const backdrop = page.locator('[data-still] > [aria-hidden="true"] canvas').last();
  await expect.poll(() => backdrop.evaluate((el) => el.getAnimations()[0]?.playState)).toBe("paused");
  await page.getByRole("button", { name: "Resume flight" }).click();
  await expect.poll(() => backdrop.evaluate((el) => el.getAnimations()[0]?.playState)).toBe("running");
  await input.pressSequentially("ori");
  const screenshot = test.info().outputPath("vade-orbit.png");
  await page.locator("[data-still]").screenshot({ path: screenshot });
  await test.info().attach("Vade Orbit", { path: screenshot, contentType: "image/png" });
  await input.pressSequentially("zon");
  await expect(page.getByText("+50 points")).toBeVisible();
});

test("An empty library can play, select a second ship by its initial and fire visible plasma", async ({
  page,
  request,
  isMobile,
}) => {
  await learnerWithWords(page, request, []);
  const learningWrites: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && /\/answer$|\/practice\/events$/.test(r.url())) learningWrites.push(r.url());
  });
  await page.goto("/play");
  await page.getByRole("button", { name: "Quick play" }).click();
  const input = page.getByRole("textbox", { name: "Type the English word" });
  if (isMobile) {
    const choices = page.getByRole("list", { name: "Other targets you can select by typing" });
    await expect(choices.getByRole("listitem")).toHaveText(["afford", "depend"]);
    const afford = page.locator('[data-item="training-afford"] [data-slot]').first();
    await expect(afford).toBeHidden();
    const hint = page.getByRole("button", { name: "↑ Hint" });
    const reveal = page.getByRole("button", { name: "Show word" });
    const [inputBox, hintBox, revealBox] = await Promise.all([
      input.boundingBox(),
      hint.boundingBox(),
      reveal.boundingBox(),
    ]);
    expect(inputBox && hintBox && hintBox.y >= inputBox.y + inputBox.height).toBe(true);
    expect(hintBox?.y).toBe(revealBox?.y);
  }
  await input.press("a");
  await expect(page.locator('[data-active="true"]')).toHaveAttribute("data-item", "training-afford");
  await expect(input).toHaveValue("a");
  await expect.poll(() => litPixels(page)).toBeGreaterThan(40);
  await page.keyboard.insertText("fford");
  await expect(page.getByText("+100 points")).toBeVisible();
  await page.getByRole("button", { name: "Finish wave" }).click();
  await expect(page.getByRole("button", { name: "Quick play" })).toBeVisible();
  expect(learningWrites).toEqual([]);
});

test("Orbit reads the effects choice from Settings and honours reduced motion", async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await learnerWithWords(page, request, []);
  await page.goto("/settings");
  const picker = page.getByRole("combobox", { name: "Orbit effects", exact: true });
  await expect(picker).toHaveValue("system");
  await expect(picker).toHaveAccessibleDescription(/Off in system settings/);
  await picker.selectOption("on");
  await page.reload();
  await expect(picker).toHaveValue("on");
  await page.goto("/play");
  await expect(picker).toHaveCount(0);
  await page.getByRole("button", { name: "Quick play" }).click();
  const sky = page.locator("[data-still]");
  await expect(sky).toHaveAttribute("data-still", "false");
  await expect
    .poll(() => sky.evaluate((el) => el.getAnimations({ subtree: true }).some((anim) => anim.playState === "running")))
    .toBe(true);
  const input = page.getByRole("textbox", { name: "Type the English word" });
  await input.press("b");
  await expect(input).toHaveValue("b");
  await expect.poll(() => litPixels(page)).toBeGreaterThan(30);
  await expect(picker).toHaveCount(0);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Flight paused" })).toBeVisible();
  await expect(picker).toHaveCount(0);

  await page.goto("/settings");
  await picker.selectOption("system");
  await page.goto("/play");
  await page.getByRole("button", { name: "Quick play" }).click();
  await expect(sky).toHaveAttribute("data-still", "true");
  await expect(input).toBeFocused();
  await page.keyboard.press("b");
  await expect(input).toHaveValue("b");
  expect(await litPixels(page)).toBe(0);
  expect(await sky.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
});
