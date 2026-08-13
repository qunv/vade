import puppeteer from "puppeteer-core";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extensionPath = path.resolve(__dirname, "..");
const chromeBin = process.env.CHROME_BIN || "/usr/bin/google-chrome-stable";
const apiBaseUrl = required("VADE_RUNTIME_BASE_URL");
const email = required("VADE_CHROME_GATE_EMAIL");
const credential = required("VADE_CHROME_GATE_CREDENTIAL");
const profileBase = required("VADE_CHROME_USER_DATA_DIR");

await offlineAndRestartFlow();
await twoProfileConflictFlow();
console.log("CHROME_RESILIENCE_GATE=PASS");

async function offlineAndRestartFlow() {
  const profile = `${profileBase}-resilience`;
  let browser = await launch(profile);
  let runtime = await openRuntime(browser);
  await configureAndSignIn(runtime.popup);

  const initialLocal = await runtime.popup.evaluate(async () => chrome.storage.local.get(["installationId", "installationKey", "settings"]));
  assert(initialLocal.installationId && initialLocal.installationKey, "installation identity missing before restart test");

  const workerSession = await runtime.workerTarget.createCDPSession();
  await setOffline(workerSession, true);
  const offlineCaptureWord = `OfflineCapture${Date.now()}`;
  await capture(runtime.popup, offlineCaptureWord, "offline capture meaning");
  const offlineCaptureMessage = await runtime.popup.$eval("#message", (el) => el.textContent || "");
  assert(offlineCaptureMessage === "Saved locally; sync is pending", `unexpected offline capture message: ${offlineCaptureMessage}`);
  let status = await send(runtime.popup, "outbox.status");
  assert(status.capture.pending === 1, `offline capture was not queued: ${JSON.stringify(status)}`);
  console.log("offline_capture_queue=PASS");

  await setOffline(workerSession, false);
  await send(runtime.popup, "outbox.flush");
  status = await send(runtime.popup, "outbox.status");
  assert(status.capture.pending === 0, `capture queue did not flush: ${JSON.stringify(status)}`);
  await send(runtime.popup, "review.sync");
  let card = await send(runtime.popup, "review.current");
  assert(card?.display_text === offlineCaptureWord && card?.custom_meaning === "offline capture meaning", `synced offline capture did not enter the explicit study queue intact: ${JSON.stringify(card)}`);
  let answer = await send(runtime.popup, "review.answer", { rating: 3, durationMs: 600 });
  assert(!answer.queued && !answer.failed, `cleanup review after offline capture failed: ${JSON.stringify(answer)}`);
  console.log("offline_capture_reconnect=PASS");

  const offlineReviewWord = `OfflineReview${Date.now()}`;
  await capture(runtime.popup, offlineReviewWord, "offline review meaning");
  await send(runtime.popup, "review.sync");
  card = await send(runtime.popup, "review.current");
  assert(card?.display_text === offlineReviewWord && card.schedule_version === 1, "offline review card was not cached at version 1");

  await setOffline(workerSession, true);
  answer = await send(runtime.popup, "review.answer", { rating: 3, durationMs: 700 });
  assert(answer.queued && !answer.failed, `offline review was not queued: ${JSON.stringify(answer)}`);
  status = await send(runtime.popup, "outbox.status");
  assert(status.review.pending === 1, `offline review queue size is wrong: ${JSON.stringify(status)}`);
  console.log("offline_review_queue=PASS");

  await setOffline(workerSession, false);
  await send(runtime.popup, "outbox.flush");
  status = await send(runtime.popup, "outbox.status");
  assert(status.review.pending === 0 && status.review.failed === 0, `offline review did not recover: ${JSON.stringify(status)}`);
  await send(runtime.popup, "review.sync");
  card = await send(runtime.popup, "review.current");
  assert(card == null, "review remained due after reconnect");
  console.log("offline_review_reconnect=PASS");

  const beforeRestart = await runtime.popup.evaluate(async () => ({
    local: await chrome.storage.local.get(["installationId", "installationKey", "settings"]),
    session: await chrome.storage.session.get(null),
    alarms: await chrome.alarms.getAll()
  }));
  assert(beforeRestart.session["auth.access"] && beforeRestart.session["auth.refresh"], "auth session missing before restart");
  assert(beforeRestart.alarms.some((alarm) => alarm.name === "vade-review-safety-sync"), "safety alarm missing before restart");

  await browser.close();
  browser = await launch(profile);
  runtime = await openRuntime(browser);
  const afterRestart = await runtime.popup.evaluate(async () => ({
    local: await chrome.storage.local.get(["installationId", "installationKey", "settings"]),
    session: await chrome.storage.session.get(null),
    alarms: await chrome.alarms.getAll()
  }));
  assert(afterRestart.local.installationKey === initialLocal.installationKey, "installation key did not persist across browser restart");
  assert(afterRestart.local.installationId === initialLocal.installationId, "installation id did not persist across browser restart");
  assert(!afterRestart.session["auth.access"] && !afterRestart.session["auth.refresh"], "session auth unexpectedly survived browser restart");
  assert(afterRestart.alarms.some((alarm) => alarm.name === "vade-review-safety-sync"), "safety alarm was not restored/preserved after restart");

  await signIn(runtime.popup);
  const reRegistered = await runtime.popup.evaluate(async () => chrome.storage.local.get(["installationId", "installationKey"]));
  assert(reRegistered.installationKey === initialLocal.installationKey, "restart sign-in changed installation key");
  assert(reRegistered.installationId === initialLocal.installationId, "restart sign-in created a different client installation");
  const alarms = await runtime.popup.evaluate(async () => chrome.alarms.getAll());
  assert(alarms.some((alarm) => alarm.name === "vade-review-safety-sync"), "safety alarm missing after restart sign-in");
  assert(alarms.some((alarm) => alarm.name === "vade-review-due"), "server-authoritative next review alarm missing after restart sign-in");
  console.log("browser_restart_resync=PASS");
  await browser.close();
}

async function twoProfileConflictFlow() {
  const browserA = await launch(`${profileBase}-profile-a`);
  const browserB = await launch(`${profileBase}-profile-b`);
  try {
    const runtimeA = await openRuntime(browserA);
    const runtimeB = await openRuntime(browserB);
    await configureAndSignIn(runtimeA.popup);
    await configureAndSignIn(runtimeB.popup);

    const word = `ConflictGate${Date.now()}`;
    await capture(runtimeA.popup, word, "conflict meaning");
    await send(runtimeA.popup, "review.sync");
    await send(runtimeB.popup, "review.sync");
    const cardA = await send(runtimeA.popup, "review.current");
    const cardB = await send(runtimeB.popup, "review.current");
    assert(cardA?.display_text === word && cardB?.display_text === word, "two profiles did not load the same due card");
    assert(cardA.schedule_version === 1 && cardB.schedule_version === 1, "profiles did not start from the same schedule version");

    const accepted = await send(runtimeA.popup, "review.answer", { rating: 3, durationMs: 500 });
    assert(!accepted.queued && !accepted.failed, `first profile review was not accepted: ${JSON.stringify(accepted)}`);

    const stale = await send(runtimeB.popup, "review.answer", { rating: 2, durationMs: 650 });
    assert(!stale.queued && !stale.failed && stale.conflict, `stale profile did not take reconciled conflict path: ${JSON.stringify(stale)}`);
    const statusB = await send(runtimeB.popup, "outbox.status");
    assert(statusB.review.pending === 0 && statusB.review.failed === 0, `stale conflict left a failure badge/outbox entry: ${JSON.stringify(statusB)}`);
    const refreshedCardB = await send(runtimeB.popup, "review.current");
    assert(refreshedCardB == null, "stale profile continued showing the already-reviewed card");
    console.log(`two_profile_conflict=PASS card=${cardA.card_id}`);
  } finally {
    await Promise.allSettled([browserA.close(), browserB.close()]);
  }
}

async function launch(userDataDir) {
  return puppeteer.launch({
    executablePath: chromeBin,
    headless: true,
    userDataDir,
    enableExtensions: [extensionPath],
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"]
  });
}

async function openRuntime(browser) {
  const workerTarget = await browser.waitForTarget(
    (target) => target.type() === "service_worker" && target.url().startsWith("chrome-extension://") && target.url().endsWith("/service-worker.js"),
    { timeout: 15000 }
  );
  const extensionId = new URL(workerTarget.url()).host;
  const popup = await browser.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.waitForSelector("#api-base-url");
  return { workerTarget, extensionId, popup };
}

async function configureAndSignIn(popup) {
  await popup.click("#open-settings");
  await popup.$eval("#api-base-url", (el, value) => { el.value = value; }, apiBaseUrl);
  await popup.$eval("#source-language", (el) => { el.value = "en"; });
  await popup.$eval("#translation-language", (el) => { el.value = "vi"; });
  await popup.click("#settings-form button[type=submit]");
  await waitForMessage(popup, "Settings saved");
  await popup.click("#close-settings");
  await signIn(popup);
}

async function signIn(popup) {
  const status = await send(popup, "auth.status");
  if (status.authenticated) return;
  await popup.$eval("#email", (el) => { el.value = ""; });
  await popup.$eval("#password", (el) => { el.value = ""; });
  await popup.type("#email", email);
  await popup.type("#password", credential);
  await popup.click("#signin-form button[type=submit]");
  await waitForMessage(popup, "Signed in");
}

async function capture(popup, word, meaning) {
  // custom-meaning lives inside a closed <details>; Puppeteer.type() cannot
  // focus it there and would keep typing into the previously focused term field.
  await popup.$eval("#capture-text", (el, value) => {
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, word);
  await popup.$eval("#custom-meaning", (el, value) => {
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, meaning);
  await popup.click("#capture-form button[type=submit]");
  await waitForOneOfMessages(popup, ["Vocabulary saved", "Saved locally; sync is pending"]);
}

async function setOffline(session, offline) {
  await session.send("Network.enable");
  await session.send("Network.emulateNetworkConditions", {
    offline,
    latency: 0,
    downloadThroughput: offline ? 0 : -1,
    uploadThroughput: offline ? 0 : -1
  });
}

function send(page, type, payload = {}) {
  return page.evaluate(({ type, payload }) => new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type, ...payload }, (response) => {
      if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
      if (!response?.ok) return reject(new Error(response?.error || "extension request failed"));
      resolve(response.data);
    });
  }), { type, payload });
}

async function waitForMessage(page, expected) {
  await page.waitForFunction((message) => (document.querySelector("#message")?.textContent || "").includes(message), {}, expected);
}

async function waitForOneOfMessages(page, expected) {
  await page.waitForFunction((messages) => messages.some((message) => (document.querySelector("#message")?.textContent || "").includes(message)), {}, expected);
}

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
