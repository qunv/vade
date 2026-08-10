import puppeteer from "puppeteer-core";
import path from "node:path";
import process from "node:process";
import http from "node:http";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extensionPath = path.resolve(__dirname, "..");
const chromeBin = process.env.CHROME_BIN || "/usr/bin/google-chrome-stable";
const apiBaseUrl = required("VADE_RUNTIME_BASE_URL");
const email = required("VADE_CHROME_GATE_EMAIL");
const credential = required("VADE_CHROME_GATE_CREDENTIAL");
const userDataDir = required("VADE_CHROME_USER_DATA_DIR");

const browser = await puppeteer.launch({
  executablePath: chromeBin,
  headless: true,
  userDataDir,
  enableExtensions: [extensionPath],
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"]
});

try {
  const workerTarget = await browser.waitForTarget(
    (target) => target.type() === "service_worker" && target.url().startsWith("chrome-extension://") && target.url().endsWith("/service-worker.js"),
    { timeout: 15000 }
  );
  const extensionId = new URL(workerTarget.url()).host;
  console.log(`extension_worker=PASS id=${extensionId}`);

  const popup = await browser.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.waitForSelector("#api-base-url");

  await popup.click("#open-settings");
  await popup.$eval("#api-base-url", (el, value) => { el.value = value; }, apiBaseUrl);
  await popup.$eval("#source-language", (el) => { el.value = "en"; });
  await popup.$eval("#translation-language", (el) => { el.value = "vi"; });
  await popup.click("#settings-form button[type=submit]");
  await waitForMessage(popup, "Settings saved");
  await popup.click("#close-settings");
  console.log("popup_settings=PASS");

  await popup.type("#email", email);
  await popup.type("#password", credential);
  await popup.click("#signin-form button[type=submit]");
  await waitForMessage(popup, "Signed in");
  console.log("popup_signin=PASS");

  const storage = await popup.evaluate(async () => {
    const [local, session] = await Promise.all([chrome.storage.local.get(null), chrome.storage.session.get(null)]);
    return {
      localKeys: Object.keys(local).sort(),
      sessionKeys: Object.keys(session).sort(),
      localHasAuth: Object.keys(local).some((key) => key.startsWith("auth.")),
      sessionHasAccess: Boolean(session["auth.access"]),
      sessionHasRefresh: Boolean(session["auth.refresh"])
    };
  });
  assert(!storage.localHasAuth, "auth material leaked to local storage");
  assert(storage.sessionHasAccess && storage.sessionHasRefresh, "session auth material missing");
  console.log(`auth_storage=PASS ${JSON.stringify(storage)}`);

  const word = `ChromeGate${Date.now()}`;
  await popup.type("#capture-text", word);
  await popup.type("#custom-meaning", "runtime gate meaning");
  await popup.click("#capture-form button[type=submit]");
  await waitForOneOfMessages(popup, ["Vocabulary saved", "Saved locally; sync is pending"]);
  const captureMessage = await popup.$eval("#message", (el) => el.textContent || "");
  assert(captureMessage === "Vocabulary saved", `capture did not sync: ${captureMessage}`);
  console.log(`popup_capture=PASS word=${word}`);

  await popup.click("#open-words");
  await popup.waitForFunction((expected) =>
    [...document.querySelectorAll(".word-item strong")].some((el) => el.textContent === expected), {}, word);
  await popup.type("#words-search", word);
  await popup.waitForFunction((expected) => {
    const visible = [...document.querySelectorAll(".word-item")];
    return visible.length === 1 && visible[0].querySelector("strong")?.textContent === expected;
  }, {}, word);
  const libraryState = await popup.evaluate(() => ({
    wordsVisible: !document.querySelector("#words-panel")?.hidden,
    savedCount: document.querySelector("#saved-count")?.textContent || "",
    status: document.querySelector(".word-item .word-status")?.textContent || ""
  }));
  assert(libraryState.wordsVisible, "saved words view did not open");
  assert(libraryState.savedCount.includes("saved word"), `saved word count missing: ${JSON.stringify(libraryState)}`);
  assert(libraryState.status === "New", `newly captured word was not shown as New: ${JSON.stringify(libraryState)}`);
  await popup.click('[data-filter="due"]');
  await popup.waitForFunction(() => document.querySelectorAll(".word-item").length === 0);
  await popup.click('[data-filter="all"]');
  await popup.waitForFunction((expected) => [...document.querySelectorAll(".word-item strong")].some((el) => el.textContent === expected), {}, word);

  await popup.click("#open-settings");
  await popup.waitForFunction(() => !document.querySelector("#settings-panel")?.hidden);
  await popup.click("#close-settings");
  await popup.waitForFunction(() => !document.querySelector("#words-panel")?.hidden);
  await popup.click("#back-to-save");
  await popup.waitForFunction(() => !document.querySelector(".save-card")?.hidden);
  console.log(`saved_words_ui=PASS ${JSON.stringify(libraryState)}`);

  const appPage = await browser.newPage();
  await appPage.goto(`chrome-extension://${extensionId}/app.html#/library`);
  await appPage.waitForFunction((expected) => [...document.querySelectorAll(".word-title")].some((el) => el.textContent === expected), {}, word);
  await appPage.evaluate((expected) => {
    const row = [...document.querySelectorAll(".word-row")].find((el) => el.querySelector(".word-title")?.textContent === expected);
    row?.click();
  }, word);
  await appPage.waitForFunction((expected) => document.querySelector(".detail-title h1")?.textContent === expected, {}, word);
  const learningCards = await appPage.evaluate(() => [...document.querySelectorAll(".learning-card-row")].map((row) => ({ title: row.querySelector("strong")?.textContent || "", badge: row.querySelector(".badge")?.textContent || "" })));
  assert(JSON.stringify(learningCards) === JSON.stringify([
    { title: "Meaning recall", badge: "New" },
    { title: "Productive recall", badge: "Locked" },
    { title: "Context cloze", badge: "Locked" }
  ]), `unexpected adaptive learning-card detail state: ${JSON.stringify(learningCards)}`);
  console.log(`adaptive_learning_detail=PASS ${JSON.stringify(learningCards)}`);
  await appPage.click("#detail-favorite");
  await appPage.waitForFunction(() => document.querySelector("#detail-favorite")?.classList.contains("active"));
  await appPage.$eval("#detail-personal-note", (el) => { el.value = "Chrome library note"; });
  await appPage.$eval("#detail-tags", (el) => { el.value = "Chrome, Runtime"; });
  await appPage.click('#memory-form button[type="submit"]');
  await appPage.waitForFunction(() => (document.querySelector("#toast")?.textContent || "").includes("Memory saved"));
  await appPage.waitForFunction(() => document.querySelector("#detail-tags")?.value.includes("Chrome"));
  await appPage.click("#detail-back");
  await appPage.waitForFunction(() => location.hash === "#/library");
  await appPage.waitForFunction((expected) => [...document.querySelectorAll(".word-title")].some((el) => el.textContent === expected), {}, word);
  console.log("full_library_ui=PASS");

  await appPage.evaluate(() => { location.hash = "#/settings"; });
  await appPage.waitForSelector("#full-settings");
  await appPage.$eval('[name="typing_practice_enabled"]', (el) => { el.checked = true; });
  await appPage.$eval('[name="new_cards_per_day"]', (el) => { el.value = "11"; });
  await appPage.$eval('[name="save_context"]', (el) => { el.checked = false; });
  await appPage.click('#full-settings button[type="submit"]');
  await appPage.waitForFunction(() => (document.querySelector("#toast")?.textContent || "").includes("Settings saved"));
  const privacySettings = await appPage.evaluate(async () => (await chrome.storage.local.get("settings")).settings || {});
  assert(privacySettings.saveContext === false && privacySettings.savePageUrl === true && privacySettings.savePageTitle === true, `privacy settings were not persisted: ${JSON.stringify(privacySettings)}`);
  console.log(`capture_privacy_settings=PASS ${JSON.stringify({ savePageUrl: privacySettings.savePageUrl, savePageTitle: privacySettings.savePageTitle, saveContext: privacySettings.saveContext })}`);
  await appPage.evaluate(() => { location.hash = "#/library"; });
  await appPage.waitForFunction((expected) => [...document.querySelectorAll(".word-title")].some((el) => el.textContent === expected), {}, word);
  await appPage.evaluate((expected) => {
    [...document.querySelectorAll(".word-row")].find((el) => el.querySelector(".word-title")?.textContent === expected)?.click();
  }, word);
  await appPage.waitForFunction(() => [...document.querySelectorAll(".practice-mode")].some((el) => el.textContent === "Typing"));
  await appPage.evaluate(() => [...document.querySelectorAll(".practice-mode")].find((el) => el.textContent === "Typing")?.click());
  await appPage.click("#typing-answer");
  await appPage.type("#typing-answer", word);
  const typingHitTest = await appPage.evaluate(() => {
    const button = document.querySelector("#typing-check");
    const rect = button?.getBoundingClientRect();
    const x = rect ? rect.left + rect.width / 2 : 0;
    const y = rect ? rect.top + rect.height / 2 : 0;
    const hit = document.elementFromPoint(x, y);
    const style = button ? getComputedStyle(button) : null;
    return { rect: rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null, hitId: hit?.id || "", hitClass: hit?.className || "", pointerEvents: style?.pointerEvents || "", visibility: style?.visibility || "", display: style?.display || "", opacity: style?.opacity || "" };
  });
  assert(typingHitTest.hitId === "typing-check", `typing check button is covered by another element: ${JSON.stringify(typingHitTest)}`);
  await appPage.click("#typing-check");
  await new Promise((resolve) => setTimeout(resolve, 250));
  const typingResult = await appPage.evaluate(() => ({
    value: document.querySelector("#typing-answer")?.value || "",
    text: document.querySelector("#typing-result")?.textContent || "",
    hidden: document.querySelector("#typing-result")?.hidden,
    correct: document.querySelector("#typing-result")?.classList.contains("correct") || false,
    buttonDisabled: document.querySelector("#typing-check")?.disabled || false,
    hash: location.hash
  }));
  assert(typingResult.correct, `typing practice did not accept the exact term: hit=${JSON.stringify(typingHitTest)} result=${JSON.stringify(typingResult)}`);
  console.log(`settings_practice_ui=PASS ${JSON.stringify(typingResult)}`);

  const reviewState = await popup.evaluate(async () => {
    const send = (type, payload = {}) => new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ type, ...payload }, (response) => {
        if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
        if (!response?.ok) return reject(new Error(response?.error || "extension message failed"));
        resolve(response.data);
      });
    });
    await send("review.sync");
    const [card, alarms, notifications] = await Promise.all([
      send("review.current"),
      chrome.alarms.getAll(),
      chrome.notifications.getAll()
    ]);
    return { card, alarms, notificationIds: Object.keys(notifications) };
  });
  assert(reviewState.card?.display_text === word, "runtime capture was not delivered to the explicit study queue");
  assert(reviewState.card?.is_new === true, "runtime capture was not marked as a new study card");
  assert(!reviewState.notificationIds.includes("vade-review-due"), "new card incorrectly created a due notification");
  assert(reviewState.alarms.some((alarm) => alarm.name === "vade-review-safety-sync"), "safety alarm missing");
  console.log(`study_queue_delivery=PASS ${JSON.stringify(reviewState)}`);

  const reviewPage = await browser.newPage();
  await reviewPage.goto(`chrome-extension://${extensionId}/review.html`);
  await reviewPage.waitForSelector("#prompt");
  await reviewPage.waitForFunction((expected) => document.querySelector("#prompt")?.textContent === expected, {}, word);
  await reviewPage.waitForFunction(() => document.querySelector("#review-mode")?.textContent === "Learn · Recall the meaning");
  await reviewPage.waitForFunction(() => document.querySelector('[data-preview="3"]')?.textContent !== "—");
  const previewCopy = await reviewPage.$eval('[data-preview="3"]', (el) => el.textContent || "");
  assert(previewCopy.length > 0 && previewCopy !== "—", `server interval preview missing: ${previewCopy}`);
  await reviewPage.click("#reveal");
  await reviewPage.click("#reveal");
  await reviewPage.click('[data-rating="3"]');
  await waitForOneOfMessages(reviewPage, ["Review saved.", "Answer saved offline"]);
  const reviewMessage = await reviewPage.$eval("#message", (el) => el.textContent || "");
  assert(reviewMessage === "Review saved.", `review did not sync: ${reviewMessage}`);
  await reviewPage.waitForFunction(() => !document.querySelector("#summary")?.hidden);
  const summaryCopy = await reviewPage.$eval("#summary-copy", (el) => el.textContent || "");
  assert(summaryCopy.includes("1 cards completed"), `session summary missing: ${summaryCopy}`);

  const postReview = await popup.evaluate(async () => {
    const outbox = await new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ type: "outbox.status" }, (response) => {
        if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
        if (!response?.ok) return reject(new Error(response?.error || "outbox status failed"));
        resolve(response.data);
      });
    });
    const [alarms, notifications] = await Promise.all([chrome.alarms.getAll(), chrome.notifications.getAll()]);
    return { outbox, alarms, notificationIds: Object.keys(notifications) };
  });
  assert(postReview.outbox.pending === 0 && postReview.outbox.failed === 0, "runtime outbox is not clean");
  assert(!postReview.notificationIds.includes("vade-review-due"), "due notification remained after review");
  assert(postReview.alarms.some((alarm) => alarm.name === "vade-review-due"), "next server-authoritative review alarm missing");
  console.log(`post_review_schedule=PASS ${JSON.stringify(postReview)}`);

  await appPage.evaluate(() => { location.hash = "#/progress"; });
  await new Promise((resolve) => setTimeout(resolve, 600));
  const progressDiagnostic = await appPage.evaluate(() => ({ hash: location.hash, text: document.querySelector("#view")?.textContent?.slice(0, 1200) || "", toast: document.querySelector("#toast")?.textContent || "" }));
  await appPage.waitForFunction(() => document.querySelector(".progress-stats") && [...document.querySelectorAll(".progress-stat span")].some((el) => el.textContent === "Reviews today"), { timeout: 10000 });
  const progressUi = await appPage.evaluate(() => ({
    reviewsToday: [...document.querySelectorAll(".progress-stat")].find((el) => el.querySelector("span")?.textContent === "Reviews today")?.querySelector("strong")?.textContent || "",
    bars: document.querySelectorAll(".workload-day").length
  }));
  assert(progressUi.reviewsToday === "1", `progress UI did not show the completed review: diag=${JSON.stringify(progressDiagnostic)} ui=${JSON.stringify(progressUi)}`);
  assert(progressUi.bars === 7, `progress workload did not render seven days: ${JSON.stringify(progressUi)}`);
  console.log(`progress_ui=PASS ${JSON.stringify(progressUi)}`);

  const smartWord = `SmartCapture${Date.now()}`;
  const smartServer = http.createServer((_request, response) => {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end('<!doctype html><html><body><main><p id="smart-source">Smart capture fixture</p></main></body></html>');
  });
  await new Promise((resolve, reject) => {
    smartServer.once("error", reject);
    smartServer.listen(0, "127.0.0.1", resolve);
  });
  try {
    const smartSettings = await popup.evaluate(async () => {
      const send = (type, payload = {}) => new Promise((resolve, reject) => chrome.runtime.sendMessage({ type, ...payload }, (response) => {
        if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
        if (!response?.ok) return reject(new Error(response?.error || "extension message failed"));
        resolve(response.data);
      }));
      const current = await send("settings.get");
      await send("settings.save", { settings: { ...current, smartCaptureEnabled: true } });
      const registered = await chrome.scripting.getRegisteredContentScripts();
      return { settings: await send("settings.get"), ids: registered.map((script) => script.id) };
    });
    assert(smartSettings.settings.smartCaptureEnabled === true, `smart capture setting not enabled: ${JSON.stringify(smartSettings)}`);
    assert(smartSettings.ids.includes("vade-smart-capture"), `smart capture content script not registered: ${JSON.stringify(smartSettings)}`);

    const address = smartServer.address();
    const smartPage = await browser.newPage();
    await smartPage.goto(`http://127.0.0.1:${address.port}/`);
    await smartPage.evaluate((selected) => {
      const paragraph = document.querySelector("#smart-source");
      paragraph.textContent = `This context contains ${selected} for the runtime gate.`;
      const node = paragraph.firstChild;
      const start = node.textContent.indexOf(selected);
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, start + selected.length);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      paragraph.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, composed: true }));
    }, smartWord);
    await smartPage.waitForFunction((expected) => {
      const root = document.querySelector("#vade-smart-capture-host")?.shadowRoot;
      return root?.querySelector(".term")?.textContent === expected && root?.querySelector("button.primary")?.textContent === "Save";
    }, {}, smartWord);
    const beforeSave = await popup.evaluate(async (query) => new Promise((resolve, reject) => chrome.runtime.sendMessage({ type: "library.search", query: { query, limit: 10 } }, (response) => {
      if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
      if (!response?.ok) return reject(new Error(response?.error || "library search failed"));
      resolve(response.data);
    })), smartWord);
    assert(beforeSave.total === 0, `smart capture fixture already existed before save: ${JSON.stringify(beforeSave)}`);
    await smartPage.evaluate(() => document.querySelector("#vade-smart-capture-host")?.shadowRoot?.querySelector("button.primary")?.click());
    await smartPage.waitForFunction(() => {
      const root = document.querySelector("#vade-smart-capture-host")?.shadowRoot;
      return root && [...root.querySelectorAll("button")].some((button) => button.textContent === "Saved");
    });
    const savedSmart = await popup.evaluate(async (query) => new Promise((resolve, reject) => chrome.runtime.sendMessage({ type: "library.search", query: { query, limit: 10 } }, (response) => {
      if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
      if (!response?.ok) return reject(new Error(response?.error || "library search failed"));
      resolve(response.data);
    })), smartWord);
    assert(savedSmart.total === 1, `smart capture did not save exactly one vocabulary item: ${JSON.stringify(savedSmart)}`);
    assert(savedSmart.items[0]?.learning_state === "NEW", `smart capture did not preserve Save != Learn: ${JSON.stringify(savedSmart)}`);
    const smartOutbox = await popup.evaluate(async () => new Promise((resolve, reject) => chrome.runtime.sendMessage({ type: "outbox.status" }, (response) => {
      if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
      if (!response?.ok) return reject(new Error(response?.error || "outbox status failed"));
      resolve(response.data);
    })));
    assert(smartOutbox.capture.pending === 0 && smartOutbox.capture.failed === 0, `smart capture outbox not clean: ${JSON.stringify(smartOutbox)}`);
    console.log(`smart_capture_ui=PASS word=${smartWord}`);
    await smartPage.close();
  } finally {
    await new Promise((resolve) => smartServer.close(resolve));
  }

  console.log(`CHROME_RUNTIME_GATE=PASS extension_id=${extensionId} word=${word}`);
} finally {
  await browser.close();
}

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function waitForMessage(page, expected) {
  await page.waitForFunction((message) => (document.querySelector("#message")?.textContent || "").includes(message), {}, expected);
}

async function waitForOneOfMessages(page, expected) {
  await page.waitForFunction((messages) => messages.some((message) => (document.querySelector("#message")?.textContent || "").includes(message)), {}, expected);
}
