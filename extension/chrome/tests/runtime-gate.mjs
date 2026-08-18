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
  await popup.reload();
  await popup.waitForSelector("#api-base-url");
  const defaultSSO = await popup.evaluate(() => ({
    containerHidden: document.querySelector("#popup-sso")?.hidden,
    visibleProviders: [...document.querySelectorAll("[data-sso-provider]")].filter((button) => !button.hidden).map((button) => button.dataset.ssoProvider)
  }));
  assert(defaultSSO.containerHidden === true && defaultSSO.visibleProviders.length === 0, `unconfigured SSO providers leaked into popup: ${JSON.stringify(defaultSSO)}`);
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
  await popup.click(".capture-extras summary");
  await popup.type("#custom-meaning", "nghĩa kiểm thử");
  await popup.click("#capture-form button[type=submit]");
  await waitForOneOfMessages(popup, ["Vocabulary saved", "Saved locally; sync is pending"]);
  const captureMessage = await popup.$eval("#message", (el) => el.textContent || "");
  assert(captureMessage === "Vocabulary saved", `capture did not sync: ${captureMessage}`);
  console.log(`popup_capture=PASS word=${word}`);

  const popupIa = await popup.evaluate(() => ({
    captureVisible: !document.querySelector(".save-card")?.hidden,
    embeddedLibrary: Boolean(document.querySelector("#words-panel")),
    shortcutLabels: [...document.querySelectorAll(".shortcut-button strong")].map((el) => el.textContent || ""),
    captureHeight: Math.round(document.querySelector('#capture-form button[type="submit"]')?.getBoundingClientRect().height || 0)
  }));
  assert(popupIa.captureVisible, `capture is not the popup default: ${JSON.stringify(popupIa)}`);
  assert(!popupIa.embeddedLibrary, `popup still embeds a mini library: ${JSON.stringify(popupIa)}`);
  assert(JSON.stringify(popupIa.shortcutLabels) === JSON.stringify(["Study", "Library"]), `popup continuation shortcuts are unexpected: ${JSON.stringify(popupIa)}`);
  assert(popupIa.captureHeight >= 44, `popup save target below 44px: ${JSON.stringify(popupIa)}`);
  await popup.click("#open-settings");
  await popup.waitForFunction(() => !document.querySelector("#settings-panel")?.hidden);
  await popup.click("#close-settings");
  await popup.waitForFunction(() => !document.querySelector("#signed-in-section")?.hidden && !document.querySelector(".save-card")?.hidden);

  const appPage = await browser.newPage();
  await appPage.goto(`chrome-extension://${extensionId}/app.html#/library`);
  await appPage.waitForFunction((expected) => [...document.querySelectorAll(".word-title")].some((el) => el.textContent === expected), {}, word);
  const fullLibraryState = await appPage.evaluate((expected) => {
    const row = [...document.querySelectorAll(".word-row")].find((el) => el.querySelector(".word-title")?.textContent === expected);
    return {
      learningState: row?.querySelector(".learning-state")?.textContent?.trim() || "",
      filterTargetHeights: [...document.querySelectorAll(".filter-chip")].map((el) => Math.round(el.getBoundingClientRect().height)),
      activeFilterPressed: document.querySelector('[data-library-filter="all"]')?.getAttribute("aria-pressed") || "",
      searchHeight: Math.round(document.querySelector("#library-search")?.getBoundingClientRect().height || 0),
      hasSingleResultsSurface: Boolean(document.querySelector(".library-word-list.card")),
      hasExploreTopics: Boolean(document.querySelector(".library-topic-callout, [href^='#/library/topics']")),
      loadMoreBelowResults: document.querySelector("#library-more")?.closest(".library-pagination") != null,
      sortLabel: document.querySelector(".library-sort-field > span")?.textContent || ""
    };
  }, word);
  assert(fullLibraryState.learningState === "New", `library did not prioritize learning state: ${JSON.stringify(fullLibraryState)}`);
  assert(fullLibraryState.filterTargetHeights.every((height) => height >= 44) && fullLibraryState.searchHeight >= 44, `library controls target below 44px: ${JSON.stringify(fullLibraryState)}`);
  assert(fullLibraryState.activeFilterPressed === "true" && fullLibraryState.hasSingleResultsSurface && !fullLibraryState.hasExploreTopics && fullLibraryState.loadMoreBelowResults && fullLibraryState.sortLabel === "Sort", `library hierarchy or accessibility regressed: ${JSON.stringify(fullLibraryState)}`);
  await appPage.evaluate((expected) => {
    const row = [...document.querySelectorAll(".word-row")].find((el) => el.querySelector(".word-title")?.textContent === expected);
    row?.click();
  }, word);
  await appPage.waitForFunction((expected) => document.querySelector(".detail-title h1")?.textContent === expected, {}, word);
  const defaultDetail = await appPage.evaluate(() => ({
    activeTab: document.querySelector(".detail-tab.active")?.textContent || "",
    hasMeaning: Boolean(document.querySelector("#meaning-list")),
    hasMemory: Boolean(document.querySelector(".memory-card")),
    memoryOpen: Boolean(document.querySelector(".memory-card")?.open),
    hasLearning: Boolean(document.querySelector(".learning-overview")),
    hasSaveMeaningsButton: Boolean(document.querySelector("#save-meanings")),
    archiveInsideMemory: Boolean(document.querySelector("#memory-form #archive-word")),
    archiveInUtilityMenu: Boolean(document.querySelector(".detail-menu #archive-word")),
    tabHeights: [...document.querySelectorAll(".detail-tab")].map((el) => Math.round(el.getBoundingClientRect().height)),
    headerActionHeights: [...document.querySelectorAll("#detail-favorite, .detail-more > summary")].map((el) => Math.round(el.getBoundingClientRect().height))
  }));
  assert(defaultDetail.activeTab === "Word" && defaultDetail.hasMeaning && defaultDetail.hasMemory && !defaultDetail.memoryOpen && !defaultDetail.hasLearning, `word detail does not default to focused user content: ${JSON.stringify(defaultDetail)}`);
  assert(!defaultDetail.hasSaveMeaningsButton && !defaultDetail.archiveInsideMemory && defaultDetail.archiveInUtilityMenu, `word detail action hierarchy regressed: ${JSON.stringify(defaultDetail)}`);
  assert(defaultDetail.tabHeights.every((height) => height >= 44) && defaultDetail.headerActionHeights.every((height) => height >= 44), `detail target below 44px: ${JSON.stringify(defaultDetail)}`);
  await appPage.setViewport({ width: 375, height: 812 });
  const detailResponsive = await appPage.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    backHeight: Math.round(document.querySelector("#detail-back")?.getBoundingClientRect().height || 0),
    disclosureHeights: [...document.querySelectorAll(".memory-card > summary, .dictionary-card > summary")].map((el) => Math.round(el.getBoundingClientRect().height)),
    visiblePrimaryActions: [...document.querySelectorAll(".detail-content .primary")].filter((el) => el.getClientRects().length > 0).length,
    wordFlowWidth: Math.round(document.querySelector(".detail-word-flow")?.getBoundingClientRect().width || 0)
  }));
  assert(!detailResponsive.overflow && detailResponsive.backHeight >= 44 && detailResponsive.disclosureHeights.every((height) => height >= 44) && detailResponsive.visiblePrimaryActions <= 1 && detailResponsive.wordFlowWidth <= 343, `word detail responsive hierarchy failed: ${JSON.stringify(detailResponsive)}`);
  await appPage.setViewport({ width: 800, height: 600 });
  await appPage.click('[data-detail-tab="learning"]');
  await appPage.waitForFunction(() => Boolean(document.querySelector(".learning-overview")));
  const detailLearningState = await appPage.$eval(".learning-overview strong", (el) => el.textContent || "");
  assert(detailLearningState === "Not studied yet", `new word detail did not explain study status: ${detailLearningState}`);
  assert((await appPage.evaluate(() => location.hash)).includes("tab=learning"), "learning subview was not encoded in the route");
  const learningCards = await appPage.evaluate(() => [...document.querySelectorAll(".learning-card-row")].map((row) => ({ title: row.querySelector("strong")?.textContent || "", badge: row.querySelector(".badge")?.textContent || "" })));
  assert(JSON.stringify(learningCards) === JSON.stringify([
    { title: "Meaning recall", badge: "New" },
    { title: "Productive recall", badge: "Locked" },
    { title: "Context cloze", badge: "Locked" }
  ]), `unexpected adaptive learning-card detail state: ${JSON.stringify(learningCards)}`);
  await appPage.click("#detail-favorite");
  await appPage.waitForFunction(() => document.querySelector("#detail-favorite")?.classList.contains("active"));
  await appPage.click('[data-detail-tab="word"]');
  await appPage.waitForFunction(() => Boolean(document.querySelector(".memory-card")) && !document.querySelector(".memory-card")?.open);
  await appPage.click(".memory-card > summary");
  await appPage.waitForFunction(() => Boolean(document.querySelector(".memory-card")?.open));
  await appPage.$eval("#detail-personal-note", (el) => { el.value = "Chrome library note"; });
  await appPage.$eval("#detail-tags", (el) => { el.value = "Chrome, Runtime"; });
  await appPage.click('#memory-form button[type="submit"]');
  await appPage.waitForFunction(() => (document.querySelector("#toast")?.textContent || "").includes("Memory saved"));
  await appPage.waitForFunction(() => document.querySelector("#detail-tags")?.value.includes("Chrome"));

  await appPage.click('[data-detail-tab="practice"]');
  await appPage.waitForSelector("#practice-modes");
  const productionModes = await appPage.evaluate(() => [...document.querySelectorAll("[data-practice-mode]")].map((el) => ({ mode: el.dataset.practiceMode, label: el.textContent || "", height: Math.round(el.getBoundingClientRect().height) })));
  assert(productionModes.some((item) => item.mode === "productive") && productionModes.some((item) => item.mode === "sentence") && productionModes.every((item) => item.height >= 44), `word production modes missing or too small: ${JSON.stringify(productionModes)}`);
  await appPage.click('[data-practice-mode="sentence"]');
  await appPage.waitForSelector("#sentence-use-form");
  await appPage.$eval("#sentence-use-answer", (el, target) => { el.value = `I can use ${target} in a useful sentence today.`; el.dispatchEvent(new Event("input", { bubbles: true })); }, word);
  await appPage.click('#sentence-use-form button[type="submit"]');
  await appPage.waitForFunction(() => !document.querySelector("#sentence-use-result")?.hidden && Boolean(document.querySelector('[data-sentence-self="clear"]')));
  const sentenceEvidence = await appPage.evaluate(() => ({
    text: document.querySelector("#sentence-use-result")?.textContent || "",
    textareaSize: Number.parseFloat(getComputedStyle(document.querySelector("#sentence-use-answer")).fontSize || "0"),
    targetHeights: [...document.querySelectorAll("[data-sentence-self]")].map((el) => Math.round(el.getBoundingClientRect().height))
  }));
  assert(/not an automated grammar score/i.test(sentenceEvidence.text) && sentenceEvidence.targetHeights.every((height) => height >= 44), `sentence-use self-check contract failed: ${JSON.stringify(sentenceEvidence)}`);
  await appPage.click('[data-sentence-self="retry"]');
  await appPage.waitForFunction(() => /not stored/i.test(document.querySelector("#practice-signal-status")?.textContent || ""));

  await appPage.click('[data-practice-mode="productive"]');
  await appPage.click("#practice-reveal");
  await appPage.waitForFunction(() => !document.querySelector("#practice-answer")?.hidden && Boolean(document.querySelector('[data-recall-self="miss"]')));
  await appPage.click('[data-recall-self="miss"]');
  await appPage.waitForFunction(() => /FSRS schedule/i.test(document.querySelector("#practice-signal-status")?.textContent || ""));
  console.log("production_word_ui=PASS");

  await appPage.click("#detail-back");
  await appPage.waitForFunction(() => location.hash === "#/library");
  await appPage.waitForFunction((expected) => [...document.querySelectorAll(".word-title")].some((el) => el.textContent === expected), {}, word);
  console.log("full_library_ui=PASS");

  await appPage.setViewport({ width: 1024, height: 768 });
  await appPage.evaluate(() => { location.hash = "#/grammar"; });
  await appPage.waitForSelector(".grammar-page");
  await appPage.waitForFunction(() => document.querySelectorAll(".grammar-group-card").length === 13);
  const grammarDesktop = await appPage.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    activeNav: document.querySelector('[data-route="grammar"]')?.classList.contains("active") === true,
    groups: document.querySelectorAll(".grammar-group-card").length,
    visibleTopics: document.querySelectorAll(".grammar-topic").length,
    levelControls: document.querySelectorAll(".grammar-level-filter, [data-grammar-level]").length,
    searchHeight: Math.round(document.querySelector("#grammar-search")?.getBoundingClientRect().height || 0),
    groupTitles: [...document.querySelectorAll(".grammar-group-card-copy h3")].map((el) => el.textContent || "")
  }));
  assert(!grammarDesktop.overflow && grammarDesktop.activeNav, `grammar desktop navigation/layout failed: ${JSON.stringify(grammarDesktop)}`);
  assert(grammarDesktop.groups === 13 && grammarDesktop.visibleTopics === 0 && grammarDesktop.levelControls === 0, `grammar hierarchy exposed too much detail or CEFR navigation: ${JSON.stringify(grammarDesktop)}`);
  assert(grammarDesktop.searchHeight >= 44 && grammarDesktop.groupTitles.includes("Tenses & time") && grammarDesktop.groupTitles.includes("Conditionals & wishes"), `grammar group index is incomplete: ${JSON.stringify(grammarDesktop)}`);

  await appPage.click('[data-grammar-group="tenses-time"]');
  await appPage.waitForFunction(() => document.querySelectorAll(".grammar-subgroup").length === 3);
  const tenseHierarchy = await appPage.evaluate(() => [...document.querySelectorAll(".grammar-subgroup > summary strong")].map((el) => el.textContent || ""));
  assert(JSON.stringify(tenseHierarchy) === JSON.stringify(["Present tenses", "Past tenses", "Future forms"]), `tense hierarchy is unexpected: ${JSON.stringify(tenseHierarchy)}`);
  const tenseGuide = await appPage.evaluate(() => ({
    title: document.querySelector(".grammar-guide h3")?.textContent || "",
    formulas: [...document.querySelectorAll(".grammar-guide-grid code")].map((el) => el.textContent || "")
  }));
  assert(tenseGuide.title && tenseGuide.formulas.includes("have/has + V3"), `tense mental model missing: ${JSON.stringify(tenseGuide)}`);
  await appPage.click(".grammar-subgroup > summary");
  await appPage.waitForFunction(() => document.querySelector(".grammar-subgroup")?.open === true && document.querySelectorAll(".grammar-subgroup:first-of-type .grammar-topic").length === 4);
  const presentTopics = await appPage.evaluate(() => [...document.querySelectorAll(".grammar-subgroup:first-of-type .grammar-topic-copy strong")].map((el) => el.textContent || ""));
  assert(presentTopics.includes("Present simple") && presentTopics.includes("Present perfect"), `present tense group is incomplete: ${JSON.stringify(presentTopics)}`);
  await appPage.click('[data-grammar-topic="present-perfect"]');
  await appPage.waitForSelector(".grammar-lesson");
  const presentPerfectLesson = await appPage.evaluate(() => ({
    title: document.querySelector("#grammar-lesson-title")?.textContent || "",
    heroFormula: document.querySelector(".grammar-hero-formula code")?.textContent || "",
    forms: [...document.querySelectorAll(".grammar-form-card > code")].map((el) => el.textContent || ""),
    formColumns: (getComputedStyle(document.querySelector(".grammar-form-grid"))?.gridTemplateColumns || "").split(" ").filter(Boolean).length,
    useCases: document.querySelectorAll(".grammar-use-card").length,
    compare: document.querySelector(".grammar-compare-card")?.textContent || "",
    mistake: document.querySelector(".grammar-mistake-card")?.textContent || "",
    quickCheck: Boolean(document.querySelector(".grammar-quick-check")),
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth
  }));
  assert(presentPerfectLesson.title === "Present perfect" && presentPerfectLesson.heroFormula === "S + have/has + V3", `present perfect lesson hero/formula failed: ${JSON.stringify(presentPerfectLesson)}`);
  assert(presentPerfectLesson.forms.length === 3 && presentPerfectLesson.useCases >= 4 && /Past simple/i.test(presentPerfectLesson.compare), `present perfect lesson structure incomplete: ${JSON.stringify(presentPerfectLesson)}`);
  assert(/yesterday/i.test(presentPerfectLesson.mistake) && presentPerfectLesson.quickCheck && !presentPerfectLesson.overflow, `present perfect learning aids regressed: ${JSON.stringify(presentPerfectLesson)}`);
  await appPage.click(".grammar-quick-check summary");
  await appPage.waitForFunction(() => /have known/i.test(document.querySelector(".grammar-quick-check details > div")?.textContent || ""));
  await appPage.click("#grammar-lesson-back");
  await appPage.waitForFunction(() => document.querySelectorAll(".grammar-subgroup").length === 3);
  await appPage.click("#grammar-groups-back");
  await appPage.waitForFunction(() => document.querySelectorAll(".grammar-group-card").length === 13);

  await appPage.click('[data-grammar-group="conditionals-wishes"]');
  await appPage.waitForFunction(() => document.querySelectorAll(".grammar-subgroup").length === 3);
  const conditionalHierarchy = await appPage.evaluate(() => [...document.querySelectorAll(".grammar-subgroup > summary strong")].map((el) => el.textContent || ""));
  assert(JSON.stringify(conditionalHierarchy) === JSON.stringify(["Conditional sentences", "Wish & If only", "Would rather & It’s time"]), `conditional/wish hierarchy is unexpected: ${JSON.stringify(conditionalHierarchy)}`);
  const conditionalGuide = await appPage.evaluate(() => [...document.querySelectorAll(".grammar-guide-grid code")].map((el) => el.textContent || ""));
  assert(conditionalGuide.includes("if + had + V3 → would have + V3"), `conditional reality model missing: ${JSON.stringify(conditionalGuide)}`);
  await appPage.click(".grammar-subgroup:nth-child(2) > summary");
  await appPage.click('[data-grammar-topic="wish-if-only"]');
  await appPage.waitForSelector(".grammar-lesson");
  const wishLesson = await appPage.evaluate(() => ({
    forms: [...document.querySelectorAll(".grammar-form-card > code")].map((el) => el.textContent || ""),
    mistake: document.querySelector(".grammar-mistake-card")?.textContent || ""
  }));
  assert(JSON.stringify(wishLesson.forms) === JSON.stringify(["wish + past simple", "wish + past perfect", "wish + would + V1"]), `wish lesson forms are incomplete: ${JSON.stringify(wishLesson)}`);
  assert(/I wish I knew/i.test(wishLesson.mistake), `wish lesson common mistake missing: ${JSON.stringify(wishLesson)}`);
  await appPage.click("#grammar-lesson-back");
  await appPage.waitForFunction(() => document.querySelectorAll(".grammar-subgroup").length === 3);

  await appPage.$eval("#grammar-search", (el) => { el.value = "wish past"; el.dispatchEvent(new Event("input", { bubbles: true })); });
  await appPage.waitForFunction(() => document.querySelectorAll(".grammar-topic").length === 1);
  const grammarSearch = await appPage.evaluate(() => ({
    titles: [...document.querySelectorAll(".grammar-topic-copy strong")].map((el) => el.textContent || ""),
    clearVisible: document.querySelector("#grammar-search-clear")?.hidden === false,
    resultGroups: [...document.querySelectorAll(".grammar-search-group > header strong")].map((el) => el.textContent || "")
  }));
  assert(JSON.stringify(grammarSearch.titles) === JSON.stringify(["Wish and if only"]), `grammar lesson search returned unexpected topics: ${JSON.stringify(grammarSearch)}`);
  assert(grammarSearch.clearVisible && JSON.stringify(grammarSearch.resultGroups) === JSON.stringify(["Conditionals & wishes"]), `grammar lesson search grouping regressed: ${JSON.stringify(grammarSearch)}`);
  await appPage.click("#grammar-search-clear");
  await appPage.waitForFunction(() => document.querySelectorAll(".grammar-subgroup").length === 3);
  await appPage.click("#grammar-groups-back");
  await appPage.waitForFunction(() => document.querySelectorAll(".grammar-group-card").length === 13);

  // Formerly shallow reference pages must now render the same complete learning contract.
  await appPage.click('[data-grammar-group="nouns-reference"]');
  await appPage.waitForFunction(() => document.querySelectorAll(".grammar-subgroup").length === 3);
  const nounGuide = await appPage.evaluate(() => [...document.querySelectorAll(".grammar-guide-grid code")].map((el) => el.textContent || ""));
  assert(nounGuide.includes("a/an · the · Ø") && nounGuide.includes("many/few · much/little · some/any"), `noun/reference mental model missing: ${JSON.stringify(nounGuide)}`);
  await appPage.click(".grammar-subgroup:nth-child(2) > summary");
  await appPage.click('[data-grammar-topic="few-little"]');
  await appPage.waitForSelector(".grammar-lesson");
  const fewLittleLesson = await appPage.evaluate(() => ({
    title: document.querySelector("#grammar-lesson-title")?.textContent || "",
    eyebrow: document.querySelector(".grammar-lesson-hero .eyebrow")?.textContent || "",
    heroFormula: document.querySelector(".grammar-hero-formula code")?.textContent || "",
    forms: [...document.querySelectorAll(".grammar-form-card > code")].map((el) => el.textContent || ""),
    formColumns: (getComputedStyle(document.querySelector(".grammar-form-grid"))?.gridTemplateColumns || "").split(" ").filter(Boolean).length,
    useCases: document.querySelectorAll(".grammar-use-card").length,
    compare: document.querySelector(".grammar-compare-card")?.textContent || "",
    mistake: document.querySelector(".grammar-mistake-card")?.textContent || "",
    quickCheck: Boolean(document.querySelector(".grammar-quick-check")),
    legacyReference: Boolean(document.querySelector(".grammar-reference-card")) || /Grammar reference/i.test(document.querySelector("#grammar-content")?.textContent || ""),
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth
  }));
  assert(fewLittleLesson.title === "Few, a few, little, a little" && fewLittleLesson.eyebrow === "Grammar lesson", `former fallback did not become a lesson: ${JSON.stringify(fewLittleLesson)}`);
  assert(JSON.stringify(fewLittleLesson.forms) === JSON.stringify(["few + plural countable noun", "a few + plural countable noun", "little + uncountable noun", "a little + uncountable noun"]), `few/little decision matrix is incomplete: ${JSON.stringify(fewLittleLesson)}`);
  assert(fewLittleLesson.heroFormula === "few / a few + plural countable · little / a little + uncountable" && fewLittleLesson.formColumns === 2 && fewLittleLesson.useCases === 2 && /article a changes the viewpoint/i.test(fewLittleLesson.compare), `few/little learning logic regressed: ${JSON.stringify(fewLittleLesson)}`);
  assert(/a few water/i.test(fewLittleLesson.mistake) && fewLittleLesson.quickCheck && !fewLittleLesson.legacyReference && !fewLittleLesson.overflow, `few/little learning aids or legacy fallback regressed: ${JSON.stringify(fewLittleLesson)}`);
  await appPage.click(".grammar-quick-check summary");
  await appPage.waitForFunction(() => /a little/i.test(document.querySelector(".grammar-quick-check details > div")?.textContent || ""));
  await appPage.click("#grammar-lesson-back");
  await appPage.click("#grammar-groups-back");
  await appPage.waitForFunction(() => document.querySelectorAll(".grammar-group-card").length === 13);

  await appPage.click('[data-grammar-group="advanced-structures"]');
  await appPage.waitForFunction(() => document.querySelectorAll(".grammar-subgroup").length === 3);
  const advancedGuide = await appPage.evaluate(() => ({
    title: document.querySelector(".grammar-guide h3")?.textContent || "",
    formulas: [...document.querySelectorAll(".grammar-guide-grid code")].map((el) => el.textContent || "")
  }));
  assert(/marked grammar/i.test(advancedGuide.title) && advancedGuide.formulas.includes("cleft · fronting · inversion"), `advanced grammar mental model missing: ${JSON.stringify(advancedGuide)}`);
  await appPage.click(".grammar-subgroup:first-of-type > summary");
  await appPage.click('[data-grammar-topic="negative-inversion"]');
  await appPage.waitForSelector(".grammar-lesson");
  const inversionLesson = await appPage.evaluate(() => ({
    formula: document.querySelector(".grammar-hero-formula code")?.textContent || "",
    compare: document.querySelector(".grammar-compare-card")?.textContent || "",
    quickCheck: Boolean(document.querySelector(".grammar-quick-check")),
    legacyReference: Boolean(document.querySelector(".grammar-reference-card"))
  }));
  assert(inversionLesson.formula === "negative phrase + auxiliary + S + V" && /Neutral vs inverted/i.test(inversionLesson.compare) && inversionLesson.quickCheck && !inversionLesson.legacyReference, `advanced former fallback lesson regressed: ${JSON.stringify(inversionLesson)}`);
  await appPage.click("#grammar-lesson-back");
  await appPage.click("#grammar-groups-back");
  await appPage.waitForFunction(() => document.querySelectorAll(".grammar-group-card").length === 13);

  await appPage.setViewport({ width: 375, height: 812 });
  const grammarMobile = await appPage.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    searchHeight: Math.round(document.querySelector("#grammar-search")?.getBoundingClientRect().height || 0),
    groups: document.querySelectorAll(".grammar-group-card").length,
    activeNav: document.querySelector('[data-route="grammar"]')?.classList.contains("active") === true
  }));
  assert(!grammarMobile.overflow && grammarMobile.activeNav && grammarMobile.groups === 13, `grammar mobile layout failed: ${JSON.stringify(grammarMobile)}`);
  assert(grammarMobile.searchHeight >= 44, `grammar mobile search target below 44px: ${JSON.stringify(grammarMobile)}`);
  await appPage.click('[data-grammar-group="nouns-reference"]');
  await appPage.waitForFunction(() => document.querySelectorAll(".grammar-subgroup").length === 3);
  await appPage.$eval(".grammar-subgroup:nth-child(2) > summary", (el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await appPage.click(".grammar-subgroup:nth-child(2) > summary");
  await appPage.waitForFunction(() => document.querySelector(".grammar-subgroup:nth-child(2)")?.open === true);
  await appPage.$eval('[data-grammar-topic="few-little"]', (el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await appPage.click('[data-grammar-topic="few-little"]');
  await appPage.waitForSelector(".grammar-lesson");
  const grammarMobileLesson = await appPage.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    formColumns: (getComputedStyle(document.querySelector(".grammar-form-grid"))?.gridTemplateColumns || "").split(" ").filter(Boolean).length,
    bodySizes: [
      document.querySelector(".grammar-form-card > p"),
      document.querySelector(".grammar-use-card > p"),
      document.querySelector(".grammar-compare-sides code"),
      document.querySelector(".grammar-mistake-card code"),
      document.querySelector(".grammar-quick-check details p")
    ].filter(Boolean).map((el) => Number.parseFloat(getComputedStyle(el).fontSize)),
    backHeight: Math.round(document.querySelector("#grammar-lesson-back")?.getBoundingClientRect().height || 0)
  }));
  assert(!grammarMobileLesson.overflow && grammarMobileLesson.formColumns === 1 && grammarMobileLesson.bodySizes.length >= 4 && grammarMobileLesson.bodySizes.every((size) => size >= 16), `grammar mobile lesson readability failed: ${JSON.stringify(grammarMobileLesson)}`);
  assert(grammarMobileLesson.backHeight >= 44, `grammar mobile lesson back target below 44px: ${JSON.stringify(grammarMobileLesson)}`);
  const seededMistakes = await popup.evaluate(async () => {
    const send = (type, payload = {}) => new Promise((resolve, reject) => chrome.runtime.sendMessage({ type, ...payload }, (response) => {
      if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
      if (!response?.ok) return reject(new Error(response?.error || "extension message failed"));
      resolve(response.data);
    }));
    await send("practice.event.record", { event: { domain: "GRAMMAR", activity: "MULTIPLE_CHOICE", target_key: "present-perfect", contrast_key: "past-simple", correct: false, occurred_at: new Date().toISOString(), metadata: { exercise_id: "runtime-seed" } } });
    await send("practice.event.record", { event: { domain: "PRONUNCIATION", activity: "LISTEN_CHOOSE", target_key: "theta", contrast_key: "s", correct: false, occurred_at: new Date().toISOString(), metadata: { word: "thin" } } });
    return send("practice.mistakes", { query: { limit: 10 } });
  });
  assert(seededMistakes.items.some((item) => item.domain === "GRAMMAR" && item.target_key === "present-perfect") && seededMistakes.items.some((item) => item.domain === "PRONUNCIATION" && item.target_key === "theta"), `practice signals were not persisted: ${JSON.stringify(seededMistakes)}`);

  await appPage.setViewport({ width: 1024, height: 768 });
  await appPage.evaluate(() => { location.hash = "#/home"; });
  await appPage.waitForSelector(".today-focus");
  await appPage.evaluate(() => { location.hash = "#/grammar"; });
  await appPage.waitForSelector(".grammar-page");
  await appPage.click('[data-grammar-section="practice"]');
  await appPage.waitForSelector(".grammar-practice-card");
  const adaptiveGrammar = await appPage.evaluate(() => ({
    topic: document.querySelector(".grammar-practice-context > span")?.textContent || "",
    prompt: document.querySelector(".grammar-practice-card > h3")?.textContent || "",
    choices: [...document.querySelectorAll("[data-grammar-practice-answer]")].map((el) => el.textContent || ""),
    targetHeights: [...document.querySelectorAll("[data-grammar-practice-answer]")].map((el) => Math.round(el.getBoundingClientRect().height))
  }));
  assert(adaptiveGrammar.topic === "Present perfect" && /yesterday/i.test(adaptiveGrammar.prompt) && adaptiveGrammar.choices.includes("saw") && adaptiveGrammar.targetHeights.every((height) => height >= 44), `adaptive grammar practice did not prioritize the weak contrast: ${JSON.stringify(adaptiveGrammar)}`);
  await appPage.click('[data-grammar-practice-answer="have seen"]');
  await appPage.waitForSelector(".grammar-practice-feedback.incorrect");
  const grammarFeedback = await appPage.evaluate(() => document.querySelector(".grammar-practice-feedback")?.textContent || "");
  assert(/finished past time/i.test(grammarFeedback) && /saw/i.test(grammarFeedback), `grammar recovery feedback is incomplete: ${grammarFeedback}`);

  await appPage.click('[data-grammar-section="produce"]');
  await appPage.waitForSelector(".grammar-production-card");
  const productionStart = await appPage.evaluate(() => ({
    source: document.querySelector(".grammar-production-prompt blockquote")?.textContent || "",
    instruction: document.querySelector(".grammar-production-prompt > p")?.textContent || "",
    textareaHeight: Math.round(document.querySelector("#grammar-production-answer")?.getBoundingClientRect().height || 0)
  }));
  assert(productionStart.source === "Someone stole my bike." && /passive/i.test(productionStart.instruction) && productionStart.textareaHeight >= 44, `grammar production entry failed: ${JSON.stringify(productionStart)}`);
  await appPage.$eval("#grammar-production-answer", (el) => { el.value = "My bike stolen."; el.dispatchEvent(new Event("input", { bubbles: true })); });
  await appPage.click('#grammar-production-form button[type="submit"]');
  await appPage.waitForSelector(".grammar-production-feedback.incorrect");
  const productionFeedback = await appPage.evaluate(() => ({
    model: document.querySelector(".grammar-production-feedback > strong")?.textContent || "",
    explanation: document.querySelector(".grammar-production-feedback > p")?.textContent || ""
  }));
  assert(productionFeedback.model === "My bike was stolen." && /was\/were \+ V3/i.test(productionFeedback.explanation), `grammar transformation feedback failed: ${JSON.stringify(productionFeedback)}`);

  await appPage.evaluate(() => { location.hash = "#/mistakes"; });
  await appPage.waitForSelector(".mistake-page");
  const mistakeBank = await appPage.evaluate(() => ({
    text: document.querySelector(".mistake-page")?.textContent || "",
    cards: document.querySelectorAll(".mistake-card").length,
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    primaryNavActive: [...document.querySelectorAll(".nav a")].some((el) => el.classList.contains("active"))
  }));
  assert(!mistakeBank.overflow && mistakeBank.cards >= 5 && /Present perfect/i.test(mistakeBank.text) && /\/θ\//.test(mistakeBank.text) && /Rewrite · My bike was stolen/i.test(mistakeBank.text) && /Use · ChromeGate/i.test(mistakeBank.text), `Mistake Bank did not surface actionable learner signals: ${JSON.stringify(mistakeBank)}`);
  assert(mistakeBank.primaryNavActive === false, `Mistake Bank should remain a recovery surface, not a primary destination: ${JSON.stringify(mistakeBank)}`);
  console.log(`grammar_map_ui=PASS ${JSON.stringify({ groups: grammarDesktop.groups, tenseSubgroups: tenseHierarchy.length, conditionalSubgroups: conditionalHierarchy.length, formerlyShallowLesson: fewLittleLesson.title, adaptivePractice: true })}`);

  await appPage.evaluate(() => { location.hash = "#/ipa"; });
  await appPage.waitForSelector(".ipa-page");
  await appPage.waitForFunction(() => document.querySelectorAll(".ipa-sound-card").length === 44);
  const ipaDesktop = await appPage.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    activeNav: document.querySelector('[data-route="ipa"]')?.classList.contains("active") === true,
    primaryLabels: [...document.querySelectorAll(".nav a span")].map((el) => el.textContent || ""),
    utilityLabels: [...document.querySelectorAll(".sidebar-utility .utility-link span")].map((el) => el.textContent || ""),
    groups: document.querySelectorAll(".ipa-group").length,
    sounds: document.querySelectorAll(".ipa-sound-card").length,
    filterTargets: [...document.querySelectorAll("[data-ipa-filter]")].map((el) => Math.round(el.getBoundingClientRect().height))
  }));
  assert(!ipaDesktop.overflow && ipaDesktop.activeNav && ipaDesktop.groups === 8 && ipaDesktop.sounds === 44, `IPA desktop map failed: ${JSON.stringify(ipaDesktop)}`);
  assert(JSON.stringify(ipaDesktop.primaryLabels) === JSON.stringify(["Today", "Today’s Reading", "Grammar", "IPA", "Library"]), `IPA navigation broke the five-item primary IA: ${JSON.stringify(ipaDesktop)}`);
  assert(ipaDesktop.utilityLabels.includes("Progress") && ipaDesktop.utilityLabels.includes("Settings") && ipaDesktop.filterTargets.every((height) => height >= 44), `IPA filters or utility navigation regressed: ${JSON.stringify(ipaDesktop)}`);

  await appPage.click('[data-ipa-filter="consonants"]');
  await appPage.waitForFunction(() => document.querySelectorAll(".ipa-sound-card").length === 24 && document.querySelectorAll(".ipa-group").length === 5);
  await appPage.click('[data-ipa-filter="all"]');
  await appPage.waitForFunction(() => document.querySelectorAll(".ipa-sound-card").length === 44);
  await appPage.$eval('[data-ipa-sound="theta"]', (el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await appPage.click('[data-ipa-sound="theta"]');
  await appPage.waitForSelector("#ipa-sound-focus");
  const thetaFocus = await appPage.evaluate(() => ({
    symbol: document.querySelector("#ipa-focus-title")?.textContent || "",
    articulation: document.querySelector(".ipa-focus-panel p")?.textContent || "",
    examples: [...document.querySelectorAll(".ipa-example-button strong")].map((el) => el.textContent || ""),
    pair: document.querySelector(".ipa-pair-panel")?.textContent || "",
    audioTargets: [...document.querySelectorAll("#ipa-sound-focus [data-ipa-speak]")].map((el) => Math.round(el.getBoundingClientRect().height))
  }));
  assert(thetaFocus.symbol === "/θ/" && /tongue tip/i.test(thetaFocus.articulation) && JSON.stringify(thetaFocus.examples) === JSON.stringify(["thin", "think"]), `IPA theta lesson failed: ${JSON.stringify(thetaFocus)}`);
  assert(/\/s\//.test(thetaFocus.pair) && /sin/i.test(thetaFocus.pair) && thetaFocus.audioTargets.length >= 4 && thetaFocus.audioTargets.every((height) => height >= 44), `IPA minimal-pair/audio targets failed: ${JSON.stringify(thetaFocus)}`);
  await appPage.click('[data-ipa-speak="thin"]');
  await appPage.waitForFunction(() => /Playing thin/i.test(document.querySelector("#ipa-audio-status")?.textContent || ""));

  await appPage.click('[data-ipa-section="practice"]');
  await appPage.waitForSelector(".ipa-challenge");
  const listenChallenge = await appPage.evaluate(() => ({
    choices: [...document.querySelectorAll("[data-ipa-answer] strong")].map((el) => el.textContent || ""),
    playHeight: Math.round(document.querySelector(".ipa-play-button")?.getBoundingClientRect().height || 0),
    prompt: document.querySelector(".ipa-challenge-prompt h3")?.textContent || ""
  }));
  assert(listenChallenge.choices.includes("/θ/") && listenChallenge.choices.includes("/s/") && listenChallenge.choices.length === 4 && listenChallenge.playHeight >= 44, `IPA adaptive listen challenge failed: ${JSON.stringify(listenChallenge)}`);
  await appPage.click('[data-ipa-answer="theta"]');
  await appPage.waitForSelector(".ipa-practice-result.correct");
  const listenResult = await appPage.evaluate(() => ({
    result: document.querySelector(".ipa-practice-result")?.textContent || "",
    score: document.querySelector(".ipa-session-score")?.textContent || ""
  }));
  assert(/thin \/θɪn\//i.test(listenResult.result) && /1\/1 correct/i.test(listenResult.score), `IPA listen feedback failed: ${JSON.stringify(listenResult)}`);

  await appPage.click('[data-ipa-practice-mode="read"]');
  await appPage.waitForFunction(() => document.querySelector(".ipa-read-prompt code")?.textContent === "/ʃɪp/");
  await appPage.click('[data-ipa-answer="ship"]');
  await appPage.waitForSelector(".ipa-practice-result.correct");
  const readResult = await appPage.evaluate(() => document.querySelector(".ipa-practice-result")?.textContent || "");
  assert(/ship \/ʃɪp\//i.test(readResult), `IPA read-transcription feedback failed: ${readResult}`);

  await appPage.setViewport({ width: 375, height: 812 });
  await appPage.click('[data-ipa-section="explore"]');
  await appPage.waitForFunction(() => document.querySelectorAll(".ipa-sound-card").length === 44);
  const ipaMobile = await appPage.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    activeNav: document.querySelector('[data-route="ipa"]')?.classList.contains("active") === true,
    primaryCount: document.querySelectorAll(".nav a").length,
    soundColumns: (getComputedStyle(document.querySelector(".ipa-sound-grid"))?.gridTemplateColumns || "").split(" ").filter(Boolean).length,
    primaryTargets: [...document.querySelectorAll(".nav a")].map((el) => Math.round(el.getBoundingClientRect().height)),
    utilityTargets: [...document.querySelectorAll(".sidebar-utility .utility-link")].map((el) => Math.round(el.getBoundingClientRect().height))
  }));
  assert(!ipaMobile.overflow && ipaMobile.activeNav && ipaMobile.primaryCount === 5 && ipaMobile.soundColumns === 3, `IPA mobile layout failed: ${JSON.stringify(ipaMobile)}`);
  assert(ipaMobile.primaryTargets.every((height) => height >= 44) && ipaMobile.utilityTargets.length === 2 && ipaMobile.utilityTargets.every((height) => height >= 44), `IPA mobile navigation targets failed: ${JSON.stringify(ipaMobile)}`);

  await appPage.setViewport({ width: 1024, height: 768 });
  await appPage.click('[data-ipa-section="listening"]');
  await appPage.waitForSelector(".listening-lab");
  const listeningStart = await appPage.evaluate(() => ({
    modes: [...document.querySelectorAll("[data-listening-mode]")].map((el) => el.textContent || ""),
    choices: [...document.querySelectorAll("[data-listening-answer]")].map((el) => el.textContent || ""),
    playHeight: Math.round(document.querySelector(".listening-play")?.getBoundingClientRect().height || 0),
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth
  }));
  assert(!listeningStart.overflow && JSON.stringify(listeningStart.modes) === JSON.stringify(["Minimal pairs", "Dictation", "Shadowing"]) && listeningStart.choices.some((value) => /ship/i.test(value)) && listeningStart.choices.some((value) => /sheep/i.test(value)) && listeningStart.playHeight >= 44, `Listening Lab entry failed: ${JSON.stringify(listeningStart)}`);
  await appPage.click('[data-listening-answer="sheep"]');
  await appPage.waitForSelector(".listening-feedback.incorrect");
  const pairFeedback = await appPage.evaluate(() => document.querySelector(".listening-feedback")?.textContent || "");
  assert(/ship/i.test(pairFeedback) && /ɪ.*iː|iː.*ɪ/s.test(pairFeedback), `minimal-pair feedback failed: ${pairFeedback}`);

  await appPage.click('[data-listening-mode="dictation"]');
  await appPage.waitForSelector("#dictation-form");
  await appPage.$eval("#dictation-answer", (el) => { el.value = "She works at office on Fridays"; el.dispatchEvent(new Event("input", { bubbles: true })); });
  await appPage.click('#dictation-form button[type="submit"]');
  await appPage.waitForSelector(".dictation-feedback.incorrect");
  const dictationFeedback = await appPage.evaluate(() => ({
    expected: document.querySelector(".dictation-feedback > strong")?.textContent || "",
    missed: [...document.querySelectorAll(".dictation-token-row .miss")].map((el) => el.textContent || ""),
    matched: [...document.querySelectorAll(".dictation-token-row .match")].map((el) => el.textContent || "")
  }));
  assert(dictationFeedback.expected === "She works at the office on Fridays." && JSON.stringify(dictationFeedback.missed) === JSON.stringify(["the"]) && dictationFeedback.matched.includes("office") && dictationFeedback.matched.includes("fridays"), `dictation alignment/feedback failed: ${JSON.stringify(dictationFeedback)}`);

  await appPage.click('[data-listening-mode="shadow"]');
  await appPage.waitForSelector(".shadowing-card");
  const shadowStart = await appPage.evaluate(() => ({
    title: document.querySelector(".listening-prompt h3")?.textContent || "",
    audioHeights: [...document.querySelectorAll(".shadow-audio-actions button")].map((el) => Math.round(el.getBoundingClientRect().height)),
    scoreText: document.querySelector(".shadowing-card")?.textContent || ""
  }));
  assert(/listen without reading/i.test(shadowStart.title) && shadowStart.audioHeights.every((height) => height >= 44) && /Unscored speaking practice/i.test(shadowStart.scoreText), `shadowing step 1 failed: ${JSON.stringify(shadowStart)}`);
  await appPage.click("#shadow-reveal");
  await appPage.waitForSelector(".shadow-chunks");
  const chunks = await appPage.evaluate(() => [...document.querySelectorAll(".shadow-chunks span")].map((el) => el.textContent || ""));
  assert(chunks.length >= 2 && chunks[0].length > 0, `shadowing thought groups missing: ${JSON.stringify(chunks)}`);
  await appPage.click("#shadow-repeated");
  await appPage.waitForSelector(".shadow-self-check");
  await appPage.click('[data-shadow-self="hard"]');
  await appPage.waitForSelector(".listening-feedback.neutral");
  const shadowFeedback = await appPage.evaluate(() => document.querySelector(".listening-feedback")?.textContent || "");
  assert(/replay it once more/i.test(shadowFeedback), `shadowing self-check feedback failed: ${shadowFeedback}`);

  await appPage.setViewport({ width: 375, height: 812 });
  const listeningMobile = await appPage.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    modeTargets: [...document.querySelectorAll("[data-listening-mode]")].map((el) => Math.round(el.getBoundingClientRect().height)),
    bodySizes: [...document.querySelectorAll(".listening-prompt > p, .listening-feedback > p")].filter((el) => el.getClientRects().length > 0).map((el) => Number.parseFloat(getComputedStyle(el).fontSize))
  }));
  assert(!listeningMobile.overflow && listeningMobile.modeTargets.every((height) => height >= 44) && listeningMobile.bodySizes.every((size) => size >= 16), `Listening Lab mobile readability failed: ${JSON.stringify(listeningMobile)}`);

  await appPage.setViewport({ width: 1024, height: 768 });
  await appPage.click('[data-ipa-section="speaking"]');
  await appPage.waitForSelector(".speaking-practice");
  const speakingPlan = await appPage.evaluate(() => ({
    privacy: document.querySelector(".speaking-privacy")?.textContent || "",
    prompt: document.querySelector(".speaking-prompt h3")?.textContent || "",
    grammar: document.querySelector(".speaking-grammar-cue strong")?.textContent || "",
    steps: [...document.querySelectorAll(".speaking-progress > span")].map((el) => el.textContent || ""),
    recentWords: [...document.querySelectorAll(".speaking-vocab strong")].map((el) => el.textContent || ""),
    startHeight: Math.round(document.querySelector("#speaking-start")?.getBoundingClientRect().height || 0),
    hasRecorderUI: Boolean(document.querySelector('[data-record], [data-microphone], input[type="file"][accept*="audio"]')),
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth
  }));
  assert(!speakingPlan.overflow && /No recording/i.test(speakingPlan.privacy) && /no transcript/i.test(speakingPlan.privacy) && speakingPlan.steps.length === 3 && speakingPlan.startHeight >= 44 && !speakingPlan.hasRecorderUI, `Speaking plan/privacy contract failed: ${JSON.stringify(speakingPlan)}`);
  assert(/learned recently/i.test(speakingPlan.prompt) && speakingPlan.grammar === "have/has + V3", `Speaking prompt did not adapt to grammar evidence: ${JSON.stringify(speakingPlan)}`);
  assert(speakingPlan.recentWords.length <= 2, `Speaking optional vocabulary should stay bounded: ${JSON.stringify(speakingPlan.recentWords)}`);
  await appPage.click(".speaking-model > summary");
  await appPage.waitForFunction(() => document.querySelector(".speaking-model")?.open === true);
  const modelButtonHeight = await appPage.$eval("[data-speaking-model]", (el) => Math.round(el.getBoundingClientRect().height));
  assert(modelButtonHeight >= 44, `Speaking model audio target below 44px: ${modelButtonHeight}`);

  await appPage.click("#speaking-start");
  await appPage.waitForSelector(".speaking-live");
  const speakingLive = await appPage.evaluate(() => ({
    timer: document.querySelector("#speaking-timer")?.textContent || "",
    copy: document.querySelector(".speaking-live > p")?.textContent || "",
    finishHeight: Math.round(document.querySelector("#speaking-finished")?.getBoundingClientRect().height || 0)
  }));
  assert(/^00:4[45]$/.test(speakingLive.timer) && /chunks/i.test(speakingLive.copy) && speakingLive.finishHeight >= 44, `Speaking live stage failed: ${JSON.stringify(speakingLive)}`);
  await appPage.click("#speaking-finished");
  await appPage.waitForSelector("#speaking-check-form");
  const speakingCheck = await appPage.evaluate(() => ({
    fieldsets: document.querySelectorAll(".speaking-rubric").length,
    radioLabels: [...document.querySelectorAll(".speaking-rubric label")].map((el) => Math.round(el.getBoundingClientRect().height)),
    copy: document.querySelector(".speaking-check-form > div:first-child")?.textContent || ""
  }));
  assert(speakingCheck.fieldsets === 3 && speakingCheck.radioLabels.length === 6 && speakingCheck.radioLabels.every((height) => height >= 44) && /not a pronunciation grade/i.test(speakingCheck.copy), `Speaking self-check accessibility/meaning failed: ${JSON.stringify(speakingCheck)}`);
  await appPage.click('#speaking-check-form button[type="submit"]');
  await appPage.waitForFunction(() => document.querySelector("#speaking-check-error")?.hidden === false);
  await appPage.click('input[name="target"][value="yes"]');
  await appPage.click('input[name="example"][value="notyet"]');
  await appPage.click('input[name="flow"][value="yes"]');
  await appPage.click('#speaking-check-form button[type="submit"]');
  await appPage.waitForSelector(".speaking-done");
  const speakingDone = await appPage.evaluate(() => ({
    title: document.querySelector(".speaking-done h3")?.textContent || "",
    gaps: [...document.querySelectorAll(".speaking-done li")].map((el) => el.textContent || ""),
    storage: document.querySelector(".speaking-done > small")?.textContent || ""
  }));
  assert(/worth another attempt/i.test(speakingDone.title) && speakingDone.gaps.some((value) => /concrete example|reason/i.test(value)) && /voice and transcript are not recorded or stored/i.test(speakingDone.storage), `Speaking recovery/storage feedback failed: ${JSON.stringify(speakingDone)}`);

  await appPage.waitForFunction(() => new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: "practice.mistakes", query: { domain: "SPEAKING", limit: 10 } }, (response) => resolve(Boolean(response?.data?.items?.some((item) => item.target_key === "speak:recent-learning"))));
  }), { timeout: 10000 });
  await appPage.evaluate(() => { location.hash = "#/mistakes"; });
  await appPage.waitForSelector(".mistake-page");
  const speakingMistake = await appPage.evaluate(() => document.querySelector(".mistake-page")?.textContent || "");
  assert(/Speaking · Talk about something useful you have learned recently/i.test(speakingMistake), `Speaking signal was not humanized in Mistake Bank: ${speakingMistake}`);

  await appPage.evaluate(() => { location.hash = "#/ipa?tab=speaking"; });
  await appPage.waitForSelector(".speaking-practice");
  const speakingDeepLink = await appPage.evaluate(() => ({
    active: document.querySelector('[data-ipa-section="speaking"]')?.classList.contains("active") === true,
    selected: document.querySelector('[data-ipa-section="speaking"]')?.getAttribute("aria-selected"),
    hash: location.hash
  }));
  assert(speakingDeepLink.active && speakingDeepLink.selected === "true" && speakingDeepLink.hash === "#/ipa?tab=speaking", `Speaking deep-link failed: ${JSON.stringify(speakingDeepLink)}`);

  await appPage.setViewport({ width: 375, height: 812 });
  const speakingMobile = await appPage.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    progressTargets: [...document.querySelectorAll(".speaking-progress > span")].map((el) => Math.round(el.getBoundingClientRect().height)),
    bodySizes: [...document.querySelectorAll(".speaking-prompt h3, .speaking-cues li, .speaking-model p")].filter((el) => el.getClientRects().length > 0).map((el) => Number.parseFloat(getComputedStyle(el).fontSize))
  }));
  assert(!speakingMobile.overflow && speakingMobile.progressTargets.every((height) => height >= 44) && speakingMobile.bodySizes.every((size) => size >= 16), `Speaking mobile readability failed: ${JSON.stringify(speakingMobile)}`);
  console.log(`ipa_practice_ui=PASS ${JSON.stringify({ sounds: ipaDesktop.sounds, groups: ipaDesktop.groups, theta: thetaFocus.symbol, mobileColumns: ipaMobile.soundColumns, listeningLab: true, speaking: true })}`);

  await appPage.setViewport({ width: 1024, height: 768 });
  await appPage.evaluate(() => { location.hash = "#/home"; });
  await appPage.waitForSelector(".today-focus");
  await appPage.waitForFunction(() => !document.querySelector("#daily-coach")?.hidden && document.querySelectorAll(".daily-coach-card").length >= 2);
  const dailyCoach = await appPage.evaluate(() => ({
    coreMode: document.querySelector(".today-focus")?.dataset.coreMode || "",
    cards: [...document.querySelectorAll(".daily-coach-card")].map((el) => el.textContent || ""),
    steps: [...document.querySelectorAll(".daily-coach-step")].map((el) => el.textContent || ""),
    text: document.querySelector("#daily-coach")?.textContent || "",
    targetHeights: [...document.querySelectorAll(".daily-coach-card")].map((el) => Math.round(el.getBoundingClientRect().height)),
    explainHeight: Math.round(document.querySelector(".daily-coach-explain > summary")?.getBoundingClientRect().height || 0),
    explainOpen: document.querySelector(".daily-coach-explain")?.open === true,
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth
  }));
  const coachStepsMatchState = dailyCoach.coreMode === "due" ? dailyCoach.steps[0] === "Step 2" : dailyCoach.steps.length === 0;
  assert(!dailyCoach.overflow && dailyCoach.cards.length >= 2 && dailyCoach.cards.length <= 3 && coachStepsMatchState && dailyCoach.targetHeights.every((height) => height >= 44) && dailyCoach.explainHeight >= 44 && !dailyCoach.explainOpen, `Daily Coach hierarchy failed: ${JSON.stringify(dailyCoach)}`);
  assert(/Present perfect/i.test(dailyCoach.text) && /Speaking · Talk about something useful you have learned recently/i.test(dailyCoach.text) && /recent miss/i.test(dailyCoach.text), `Daily Coach did not adapt to the newest evidence-based focuses: ${JSON.stringify(dailyCoach)}`);
  assert(!/%/.test(dailyCoach.text) && !/mastery|level score/i.test(dailyCoach.text), `Daily Coach invented learner scoring: ${dailyCoach.text}`);
  await appPage.setViewport({ width: 375, height: 812 });
  const coachMobile = await appPage.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    bodySizes: [...document.querySelectorAll(".daily-coach-evidence")].map((el) => Number.parseFloat(getComputedStyle(el).fontSize)),
    cards: document.querySelectorAll(".daily-coach-card").length
  }));
  assert(!coachMobile.overflow && coachMobile.cards >= 2 && coachMobile.bodySizes.length >= 2 && coachMobile.bodySizes.every((size) => size >= 16), `Daily Coach mobile readability failed: ${JSON.stringify(coachMobile)}`);
  console.log(`daily_coach_ui=PASS ${JSON.stringify({ cards: dailyCoach.cards.length, firstStep: dailyCoach.steps[0] })}`);

  await appPage.setViewport({ width: 1024, height: 768 });
  await appPage.evaluate(() => { location.hash = "#/settings"; });
  await appPage.waitForSelector("#full-settings");
  await appPage.setViewport({ width: 1024, height: 768 });
  const settingsDesktop = await appPage.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    subnavVisible: getComputedStyle(document.querySelector(".settings-subnav")).display !== "none",
    saveHidden: document.querySelector("#settings-save-bar")?.hidden === true,
    majorSections: document.querySelectorAll(".settings-major-section").length,
    themeTargets: [...document.querySelectorAll(".theme-choice")].map((el) => Math.round(el.getBoundingClientRect().height)),
    helperSizes: [...document.querySelectorAll(".settings-content .toggle-row small, .settings-content .settings-preference-group > p")].map((el) => Number.parseFloat(getComputedStyle(el).fontSize))
  }));
  assert(!settingsDesktop.overflow && settingsDesktop.subnavVisible && settingsDesktop.saveHidden && settingsDesktop.majorSections === 4 && settingsDesktop.themeTargets.every((height) => height >= 44) && settingsDesktop.helperSizes.every((size) => size >= 12), `settings desktop hierarchy failed: ${JSON.stringify(settingsDesktop)}`);
  await appPage.setViewport({ width: 375, height: 812 });
  const settingsMobile = await appPage.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    subnavHidden: getComputedStyle(document.querySelector(".settings-subnav")).display === "none",
    saveHidden: document.querySelector("#settings-save-bar")?.hidden === true,
    controlHeights: [...document.querySelectorAll('#full-settings input:not([type="checkbox"]):not([type="hidden"]):not([type="radio"]), #full-settings select, #settings-account button, .theme-choice')].filter((el) => el.getClientRects().length > 0).map((el) => Math.round(el.getBoundingClientRect().height))
  }));
  assert(!settingsMobile.overflow && settingsMobile.subnavHidden && settingsMobile.saveHidden && settingsMobile.controlHeights.every((height) => height >= 44), `settings mobile accessibility failed: ${JSON.stringify(settingsMobile)}`);
  await appPage.setViewport({ width: 800, height: 600 });
  const passwordSecurity = await appPage.evaluate(() => ({
    status: document.querySelector("#password-signin-status")?.textContent || "",
    setupVisible: Boolean(document.querySelector("#password-setup-form")),
    sectionVisible: Boolean(document.querySelector(".account-security-section")),
    redundantSuccessBanner: Boolean(document.querySelector(".account-security-note.success"))
  }));
  assert(passwordSecurity.sectionVisible && passwordSecurity.status === "Password enabled" && !passwordSecurity.setupVisible && !passwordSecurity.redundantSuccessBanner, `password account security state is wrong: ${JSON.stringify(passwordSecurity)}`);
  await appPage.$eval('[name="new_cards_per_day"]', (el) => { el.value = "11"; el.dispatchEvent(new Event("input", { bubbles: true })); });
  let settingsDirty = await appPage.evaluate(() => ({ disabled: document.querySelector('#full-settings button[type="submit"]')?.disabled, state: document.querySelector('#settings-save-state')?.textContent || "", visible: document.querySelector("#settings-save-bar")?.hidden === false }));
  assert(settingsDirty.disabled === false && settingsDirty.visible && settingsDirty.state === "Unsaved changes", `settings dirty state missing: ${JSON.stringify(settingsDirty)}`);
  await appPage.click("#settings-discard");
  const settingsDiscarded = await appPage.evaluate(() => ({ value: document.querySelector('[name="new_cards_per_day"]')?.value || "", hidden: document.querySelector("#settings-save-bar")?.hidden === true }));
  assert(settingsDiscarded.value !== "11" && settingsDiscarded.hidden, `settings discard did not restore baseline: ${JSON.stringify(settingsDiscarded)}`);
  await appPage.$eval('[name="typing_practice_enabled"]', (el) => { el.checked = true; el.dispatchEvent(new Event("change", { bubbles: true })); });
  await appPage.$eval('[name="new_cards_per_day"]', (el) => { el.value = "11"; el.dispatchEvent(new Event("input", { bubbles: true })); });
  await appPage.$eval('[name="save_context"]', (el) => { el.checked = false; el.dispatchEvent(new Event("change", { bubbles: true })); });
  await appPage.click('[name="theme_mode"][value="dark"]');
  settingsDirty = await appPage.evaluate(() => ({ disabled: document.querySelector('#full-settings button[type="submit"]')?.disabled, state: document.querySelector('#settings-save-state')?.textContent || "", visible: document.querySelector("#settings-save-bar")?.hidden === false }));
  assert(settingsDirty.disabled === false && settingsDirty.visible && settingsDirty.state === "Unsaved changes", `settings dirty state missing before save: ${JSON.stringify(settingsDirty)}`);
  await appPage.click('#full-settings button[type="submit"]');
  await appPage.waitForFunction(() => (document.querySelector("#toast")?.textContent || "").includes("Settings saved"));
  await appPage.waitForFunction(() => document.documentElement.dataset.themePreference === "dark" && document.documentElement.dataset.theme === "dark");
  await popup.waitForFunction(() => document.documentElement.dataset.themePreference === "dark" && document.documentElement.dataset.theme === "dark");
  const privacySettings = await appPage.evaluate(async () => (await chrome.storage.local.get("settings")).settings || {});
  assert(privacySettings.saveContext === false && privacySettings.savePageUrl === true && privacySettings.savePageTitle === true, `privacy settings were not persisted: ${JSON.stringify(privacySettings)}`);
  assert(privacySettings.themeMode === "dark", `dark theme preference was not persisted: ${JSON.stringify(privacySettings)}`);
  console.log(`capture_privacy_settings=PASS ${JSON.stringify({ savePageUrl: privacySettings.savePageUrl, savePageTitle: privacySettings.savePageTitle, saveContext: privacySettings.saveContext })}`);
  await appPage.evaluate(() => { location.hash = "#/library"; });
  await appPage.waitForFunction((expected) => [...document.querySelectorAll(".word-title")].some((el) => el.textContent === expected), {}, word);
  await appPage.evaluate((expected) => {
    [...document.querySelectorAll(".word-row")].find((el) => el.querySelector(".word-title")?.textContent === expected)?.click();
  }, word);
  await appPage.waitForFunction(() => document.querySelector(".detail-tab.active")?.textContent === "Word");
  await appPage.click('[data-detail-tab="practice"]');
  await appPage.waitForFunction(() => [...document.querySelectorAll(".practice-mode")].some((el) => el.textContent === "Typing"));
  assert((await appPage.evaluate(() => location.hash)).includes("tab=practice"), "practice subview was not encoded in the route");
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
  await reviewPage.setViewport({ width: 375, height: 812, deviceScaleFactor: 1 });
  await reviewPage.goto(`chrome-extension://${extensionId}/review.html`);
  await reviewPage.waitForFunction(() => document.documentElement.dataset.themePreference === "dark" && document.documentElement.dataset.theme === "dark");
  await reviewPage.waitForSelector("#prompt");
  await reviewPage.waitForFunction((expected) => document.querySelector("#prompt")?.textContent === expected, {}, word);
  await reviewPage.waitForFunction(() => document.querySelector("#review-mode")?.textContent === "Learn · Recall the meaning");
  await reviewPage.waitForFunction(() => document.querySelector('[data-preview="3"]')?.textContent !== "—");
  const previewCopy = await reviewPage.$eval('[data-preview="3"]', (el) => el.textContent || "");
  assert(previewCopy.length > 0 && previewCopy !== "—", `server interval preview missing: ${previewCopy}`);
  const reviewUi = await reviewPage.evaluate(() => ({
    pronunciationHeight: Math.round(document.querySelector("#speak")?.getBoundingClientRect().height || 0),
    cardKindVisible: !document.querySelector("#card-kind")?.hidden,
    promptSize: Number.parseFloat(getComputedStyle(document.querySelector("#prompt")).fontSize || "0"),
    horizontalOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
  }));
  assert(reviewUi.pronunciationHeight >= 44, `pronunciation target below 44px: ${JSON.stringify(reviewUi)}`);
  assert(reviewUi.cardKindVisible && reviewUi.promptSize >= 38 && reviewUi.horizontalOverflow <= 1, `review hierarchy/responsiveness regressed: ${JSON.stringify(reviewUi)}`);
  await reviewPage.click("#reveal");
  assert(await reviewPage.$eval("#card-kind", (el) => el.hidden), "redundant review badge remained after first exposure");
  await reviewPage.click("#reveal");
  const revealedUi = await reviewPage.evaluate(() => {
    const answer = document.querySelector("#answer-area")?.getBoundingClientRect();
    const ratings = document.querySelector("#ratings")?.getBoundingClientRect();
    return {
      ratingHeights: [...document.querySelectorAll("[data-rating]")].map((el) => Math.round(el.getBoundingClientRect().height)),
      answerToRatingsGap: answer && ratings ? Math.round(ratings.top - answer.bottom) : -1
    };
  });
  assert(revealedUi.ratingHeights.every((height) => height >= 44) && revealedUi.answerToRatingsGap >= 0 && revealedUi.answerToRatingsGap <= 24, `revealed review actions regressed: ${JSON.stringify(revealedUi)}`);
  await reviewPage.click('[data-rating="3"]');
  await reviewPage.waitForFunction(() => !document.querySelector("#rating-feedback")?.hidden && (document.querySelector("#rating-feedback-copy")?.textContent || "").includes("Next review"));
  const reviewMessage = await reviewPage.$eval("#rating-feedback-copy", (el) => el.textContent || "");
  const selectedRating = await reviewPage.$eval('[data-rating="3"]', (el) => el.classList.contains("is-selected"));
  assert(reviewMessage.startsWith("Good · Next review ") && selectedRating, `inline authoritative next-review feedback missing: ${reviewMessage}`);
  await reviewPage.waitForFunction(() => !document.querySelector("#summary")?.hidden);
  const summaryCopy = await reviewPage.$eval("#summary-copy", (el) => el.textContent || "");
  assert(summaryCopy.includes("1 card completed"), `session summary missing: ${summaryCopy}`);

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
  await reviewPage.close();

  await appPage.click('[data-detail-tab="learning"]');
  await appPage.waitForFunction(() => Boolean(document.querySelector(".learning-card-list")));
  await appPage.reload({ waitUntil: "domcontentloaded" });
  await appPage.waitForFunction((expected) => document.querySelector(".detail-title h1")?.textContent === expected, {}, word);
  await appPage.waitForFunction(() => document.querySelector(".learning-card-schedule") && document.querySelectorAll(".review-history-row").length >= 1);
  const scheduleTransparency = await appPage.evaluate(() => ({
    next: document.querySelector(".learning-card-schedule strong")?.textContent || "",
    absolute: document.querySelector(".learning-card-schedule small")?.textContent || "",
    metrics: [...document.querySelectorAll(".memory-metric")].map((el) => ({ value: el.querySelector("strong")?.textContent || "", label: el.querySelector("small")?.textContent || "" })),
    history: [...document.querySelectorAll(".review-history-row")].map((el) => ({ title: el.querySelector(".review-history-copy strong")?.textContent || "", next: el.querySelector(".review-history-next")?.textContent || "" }))
  }));
  assert(scheduleTransparency.next.startsWith("Next review in "), `relative next-review copy missing: ${JSON.stringify(scheduleTransparency)}`);
  assert(scheduleTransparency.absolute.length > 0, `absolute next-review time missing: ${JSON.stringify(scheduleTransparency)}`);
  assert(scheduleTransparency.metrics.some((metric) => metric.label === "Stability") && scheduleTransparency.metrics.some((metric) => metric.label === "Difficulty") && scheduleTransparency.metrics.some((metric) => metric.label === "Reviews"), `FSRS memory metrics missing: ${JSON.stringify(scheduleTransparency)}`);
  assert(scheduleTransparency.history[0]?.title.startsWith("Good · Meaning") && scheduleTransparency.history[0]?.next.startsWith("next "), `review timeline missing: ${JSON.stringify(scheduleTransparency)}`);
  console.log(`review_schedule_transparency=PASS ${JSON.stringify(scheduleTransparency)}`);

  await appPage.evaluate(() => { location.hash = "#/settings"; });
  await appPage.waitForSelector('[name="theme_mode"][value="light"]');
  await appPage.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
  await appPage.click('[name="theme_mode"][value="light"]');
  await appPage.click('#full-settings button[type="submit"]');
  await appPage.waitForFunction(() => document.documentElement.dataset.themePreference === "light" && document.documentElement.dataset.theme === "light");
  assert((await popup.evaluate(() => document.documentElement.dataset.theme)) === "light", "explicit light theme did not sync to popup");
  await appPage.click('[name="theme_mode"][value="system"]');
  await appPage.click('#full-settings button[type="submit"]');
  await appPage.waitForFunction(() => document.documentElement.dataset.themePreference === "system" && document.documentElement.dataset.theme === "dark");
  await appPage.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
  await appPage.waitForFunction(() => document.documentElement.dataset.themePreference === "system" && document.documentElement.dataset.theme === "light");
  const themeSettings = await appPage.evaluate(async () => ({
    stored: (await chrome.storage.local.get("settings")).settings?.themeMode || "",
    preference: document.documentElement.dataset.themePreference || "",
    resolved: document.documentElement.dataset.theme || "",
    choiceHeights: [...document.querySelectorAll(".theme-choice")].map((el) => Math.round(el.getBoundingClientRect().height))
  }));
  assert(themeSettings.stored === "system" && themeSettings.preference === "system" && themeSettings.resolved === "light", `system theme did not follow OS preference: ${JSON.stringify(themeSettings)}`);
  assert(themeSettings.choiceHeights.every((height) => height >= 44), `theme choice target below 44px: ${JSON.stringify(themeSettings)}`);
  await appPage.emulateMediaFeatures([]);

  await appPage.evaluate(() => { location.hash = "#/progress"; });
  await new Promise((resolve) => setTimeout(resolve, 600));
  const progressDiagnostic = await appPage.evaluate(() => ({ hash: location.hash, text: document.querySelector("#view")?.textContent?.slice(0, 1200) || "", toast: document.querySelector("#toast")?.textContent || "" }));
  await appPage.waitForFunction(() => document.querySelector(".progress-stats") && [...document.querySelectorAll(".progress-stat span")].some((el) => el.textContent === "Scored attempts"), { timeout: 10000 });
  const progressUi = await appPage.evaluate(() => ({
    reviewsToday: [...document.querySelectorAll(".progress-stat")].find((el) => el.querySelector("span")?.textContent === "Scored attempts")?.querySelector("strong")?.textContent || "",
    focusVisible: Boolean(document.querySelector(".progress-focus")),
    focusAction: document.querySelector(".progress-focus-action")?.textContent || "",
    healthVisible: Boolean(document.querySelector(".health-stats")),
    todayMarker: document.querySelector(".workload-day.is-today .workload-today")?.textContent || "",
    bars: document.querySelectorAll(".workload-day").length
  }));
  assert(progressUi.reviewsToday === "1", `progress UI did not show the completed review: diag=${JSON.stringify(progressDiagnostic)} ui=${JSON.stringify(progressUi)}`);
  assert(progressUi.focusVisible && progressUi.focusAction && progressUi.healthVisible, `progress hierarchy missing next-step or health sections: ${JSON.stringify(progressUi)}`);
  assert(progressUi.todayMarker === "Today", `progress workload did not identify today: ${JSON.stringify(progressUi)}`);
  assert(progressUi.bars === 7, `progress workload did not render seven days: ${JSON.stringify(progressUi)}`);
  console.log(`progress_ui=PASS ${JSON.stringify(progressUi)}`);

  await appPage.evaluate(() => {
    setTimeout(async () => {
      const current = await new Promise((resolve) => chrome.runtime.sendMessage({ type: "settings.get" }, (response) => resolve(response?.data || {})));
      chrome.runtime.sendMessage({ type: "settings.save", settings: { ...current, uiLocale: "vi" } });
    }, 0);
  });
  await appPage.waitForFunction(() => document.documentElement.lang === "vi" && [...document.querySelectorAll(".nav a span")].some((el) => el.textContent === "Hôm nay") && [...document.querySelectorAll(".progress-stat span")].some((el) => el.textContent === "Lượt chấm điểm"), { timeout: 15000 });
  await popup.waitForFunction(() => document.documentElement.lang === "vi" && [...document.querySelectorAll(".shortcut-button strong")].map((el) => el.textContent).join("|") === "Học|Thư viện", { timeout: 15000 });
  const viRuntime = await appPage.evaluate(async () => {
    const settings = (await chrome.storage.local.get("settings")).settings || {};
    return { lang: document.documentElement.lang, uiLocale: settings.uiLocale || "", sourceLanguage: settings.sourceLanguage || "", translationLanguage: settings.translationLanguage || "" };
  });
  assert(viRuntime.lang === "vi" && viRuntime.uiLocale === "vi" && viRuntime.sourceLanguage === "en" && viRuntime.translationLanguage === "vi", `UI locale changed learning-language settings: ${JSON.stringify(viRuntime)}`);
  console.log(`i18n_vi_runtime=PASS ${JSON.stringify(viRuntime)}`);

  await appPage.evaluate(() => {
    setTimeout(async () => {
      const current = await new Promise((resolve) => chrome.runtime.sendMessage({ type: "settings.get" }, (response) => resolve(response?.data || {})));
      chrome.runtime.sendMessage({ type: "settings.save", settings: { ...current, uiLocale: "en" } });
    }, 0);
  });
  await appPage.waitForFunction(() => document.documentElement.lang === "en" && [...document.querySelectorAll(".nav a span")].some((el) => el.textContent === "Today") && [...document.querySelectorAll(".progress-stat span")].some((el) => el.textContent === "Scored attempts"), { timeout: 15000 });
  await popup.waitForFunction(() => document.documentElement.lang === "en" && [...document.querySelectorAll(".shortcut-button strong")].map((el) => el.textContent).join("|") === "Study|Library", { timeout: 15000 });

  const responsiveStates = [];
  for (const viewport of [{ width: 375, height: 812 }, { width: 768, height: 900 }, { width: 812, height: 375 }, { width: 1024, height: 900 }, { width: 1440, height: 900 }]) {
    await appPage.setViewport(viewport);
    await appPage.evaluate(() => { location.hash = "#/home"; });
    await appPage.waitForFunction(() => document.querySelector(".today-focus") && document.querySelectorAll(".nav a").length === 5);
    responsiveStates.push(await appPage.evaluate(({ viewportWidth, viewportHeight }) => ({
      width: viewportWidth,
      height: viewportHeight,
      navCount: document.querySelectorAll(".nav a").length,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      primaryTargets: [...document.querySelectorAll(".nav a")].map((el) => Math.round(el.getBoundingClientRect().height)),
      settingsTarget: Math.round(document.querySelector(".utility-link")?.getBoundingClientRect().height || 0)
    }), { viewportWidth: viewport.width, viewportHeight: viewport.height }));
  }
  assert(responsiveStates.every((state) => state.navCount === 5 && !state.overflow && state.primaryTargets.every((height) => height >= 44) && state.settingsTarget >= 44), `responsive IA failed: ${JSON.stringify(responsiveStates)}`);
  await appPage.setViewport({ width: 800, height: 600 });
  await appPage.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  const reducedMotion = await appPage.evaluate(() => {
    const target = document.querySelector(".primary, .daily-coach-card, .nav a");
    const style = target ? getComputedStyle(target) : null;
    return { transitionDuration: style?.transitionDuration || "", transform: style?.transform || "" };
  });
  assert(reducedMotion.transitionDuration.includes("0.00001") || reducedMotion.transitionDuration.includes("0.01ms") || reducedMotion.transitionDuration === "0s", `reduced motion override missing: ${JSON.stringify(reducedMotion)}`);
  await appPage.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "no-preference" }]);

  // Regression: a reminder used to cache only activeReviewCard while review.html
  // read activeStudySession. A previously empty snapshot therefore erased the
  // card that caused the notification. Create a truly due server card, poison
  // that old empty-session state, then invoke the exact notification-open path.
  const notificationWord = `NotificationGate${Date.now()}`;
  const notificationSetup = await popup.evaluate(async ({ baseUrl, word }) => {
    const sessionAuth = await chrome.storage.session.get("auth.access");
    const local = await chrome.storage.local.get("installationId");
    const access = sessionAuth["auth.access"];
    if (!access) throw new Error("missing runtime access token");
    const call = async (path, options = {}) => {
      const response = await fetch(`${baseUrl}${path}`, {
        ...options,
        headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json", ...(options.headers || {}) }
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(`runtime API ${path}: ${response.status} ${JSON.stringify(payload)}`);
      return payload.data;
    };
    const capturedAt = new Date().toISOString();
    const capture = await call("/v1/vocabulary/captures", {
      method: "POST",
      body: JSON.stringify({
        client_capture_id: crypto.randomUUID(), installation_id: local.installationId,
        source_language: "en", translation_language: "vi", item_type: "WORD", text: word,
        custom_meaning: "notification regression meaning", source_type: "MANUAL",
        anchor_data: {}, metadata: { runtime_notification_gate: true }, captured_at: capturedAt
      })
    });
    const reviewedAt = new Date(Date.now() - 20 * 60 * 1000).toISOString();
    const reviewed = await call(`/v1/reviews/${encodeURIComponent(capture.card_id)}/answer`, {
      method: "POST",
      body: JSON.stringify({
        client_review_id: crypto.randomUUID(), installation_id: local.installationId,
        rating: 3, reviewed_at: reviewedAt, schedule_version: capture.schedule_version,
        duration_ms: 50, response_data: { runtime_notification_gate: true }
      })
    });
    if (Date.parse(reviewed.due_at) > Date.now()) throw new Error(`fixture did not become due: ${JSON.stringify(reviewed)}`);
    await chrome.storage.session.set({
      activeStudySession: { cards: [], index: 0, startedAt: Date.now() - 60000, source: "study", dueCount: 0, newAvailable: 0 }
    });
    const send = (type, data = {}) => new Promise((resolve, reject) => chrome.runtime.sendMessage({ type, ...data }, (response) => {
      if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
      if (!response?.ok) return reject(new Error(response?.error || "extension message failed"));
      resolve(response.data);
    }));
    const synced = await send("review.sync");
    const state = await chrome.storage.session.get(["notificationReviewCard", "activeStudySession", "activeReviewCard"]);
    const notifications = await chrome.notifications.getAll();
    return { capture, reviewed, synced, state, notificationIds: Object.keys(notifications) };
  }, { baseUrl: apiBaseUrl, word: notificationWord });
  assert(notificationSetup.synced?.due === true, `due reminder was not synchronized: ${JSON.stringify(notificationSetup)}`);
  assert(notificationSetup.state.notificationReviewCard?.display_text === notificationWord, `notification target missing: ${JSON.stringify(notificationSetup.state)}`);
  assert((notificationSetup.state.activeStudySession?.cards || []).length === 0, "notification sync unexpectedly mutated the explicit study session");
  assert(notificationSetup.notificationIds.includes("vade-review-due"), "due notification was not created");

  const openedNotification = await popup.evaluate(async () => new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type: "review.notification.open" }, (response) => {
      if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
      if (!response?.ok) return reject(new Error(response?.error || "notification open failed"));
      resolve(response.data);
    });
  }));
  assert(openedNotification.cardId === notificationSetup.capture.card_id && openedNotification.count >= 1, `notification did not seed the due session: ${JSON.stringify(openedNotification)}`);
  const notificationSession = await popup.evaluate(async () => {
    const state = await chrome.storage.session.get(["activeStudySession", "activeReviewCard", "notificationReviewCard"]);
    return state;
  });
  assert(notificationSession.activeStudySession?.source === "notification", `notification session source missing: ${JSON.stringify(notificationSession)}`);
  assert(notificationSession.activeReviewCard?.display_text === notificationWord, `stale empty session still hid reminder card: ${JSON.stringify(notificationSession)}`);
  assert(!notificationSession.notificationReviewCard, "notification target was not consumed after opening");

  await new Promise((resolve) => setTimeout(resolve, 250));
  const notificationPages = (await browser.pages()).filter((page) => page.url() === `chrome-extension://${extensionId}/review.html`);
  assert(notificationPages.length >= 1, "notification click path did not open review.html");
  const notificationPage = notificationPages.at(-1);
  await notificationPage.waitForFunction((expected) => document.querySelector("#prompt")?.textContent === expected, {}, notificationWord);
  const notificationPrompt = await notificationPage.$eval("#prompt", (el) => el.textContent || "");
  assert(notificationPrompt === notificationWord, `notification review page showed the wrong card: ${notificationPrompt}`);
  console.log(`notification_review_open=PASS word=${notificationWord}`);
  const notificationCleanup = await popup.evaluate(async () => new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type: "review.answer", rating: 3, durationMs: 50 }, (response) => {
      if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
      if (!response?.ok) return reject(new Error(response?.error || "notification cleanup failed"));
      resolve(response.data);
    });
  }));
  assert(!notificationCleanup.queued && !notificationCleanup.failed, `notification card cleanup failed: ${JSON.stringify(notificationCleanup)}`);
  await notificationPage.close();

  const smartWord = `SmartCapture${Date.now()}`;
  const smartServer = http.createServer((_request, response) => {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end('<!doctype html><html><body><main><p id="smart-source">Smart capture fixture</p></main><script>document.addEventListener("pointerdown",event=>event.stopImmediatePropagation(),true);</script></body></html>');
  });
  await new Promise((resolve, reject) => {
    smartServer.once("error", reject);
    smartServer.listen(0, "127.0.0.1", resolve);
  });
  try {
    const address = smartServer.address();
    const smartUrl = `http://127.0.0.1:${address.port}/`;
    const smartPage = await browser.newPage();
    await smartPage.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
    await smartPage.goto(smartUrl);

    const legacyTabId = await popup.evaluate(async (url) => {
      const [tab] = await chrome.tabs.query({ url: `${url}*` });
      if (!tab?.id) throw new Error(`smart capture fixture tab not found for ${url}`);
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          globalThis.__vadeSmartCaptureInstalled = "legacy-instance";
          const stale = document.createElement("div");
          stale.id = "vade-smart-capture-host";
          stale.dataset.legacyFixture = "preexisting";
          document.documentElement.append(stale);
        }
      });
      return tab.id;
    }, smartUrl);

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
    const takeoverState = await popup.evaluate(async (tabId) => {
      const [result] = await chrome.scripting.executeScript({
        target: { tabId },
        func: () => ({
          marker: globalThis.__vadeSmartCaptureInstalled,
          owner: document.documentElement.getAttribute("data-vade-smart-capture-owner"),
          legacyHosts: document.querySelectorAll('#vade-smart-capture-host[data-legacy-fixture="preexisting"]').length
        })
      });
      return result?.result || null;
    }, legacyTabId);
    assert(takeoverState?.marker && takeoverState.marker !== "legacy-instance", `smart capture did not take over legacy tab state: ${JSON.stringify(takeoverState)}`);
    assert(takeoverState.owner === takeoverState.marker && takeoverState.legacyHosts === 0, `smart capture legacy host was not reconciled: ${JSON.stringify(takeoverState)}`);
    console.log("smart_capture_legacy_takeover=PASS");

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
      const host = document.querySelector("#vade-smart-capture-host");
      const root = host?.shadowRoot;
      return host?.dataset.theme === "dark" && root?.querySelector(".term")?.textContent === expected && root?.querySelector("button.primary")?.textContent === "Save to Vade";
    }, {}, smartWord);
    await smartPage.waitForFunction(() => {
      const root = document.querySelector("#vade-smart-capture-host")?.shadowRoot?.querySelector(".shell");
      return root && ["preview-ready", "preview-unavailable", "ready"].includes(root.dataset.state);
    }, { timeout: 15000 });
    const smartPreviewState = await smartPage.$eval("#vade-smart-capture-host", (host) => ({
      state: host.shadowRoot?.querySelector(".shell")?.dataset.state || "",
      senseCount: host.shadowRoot?.querySelectorAll(".sense-choice")?.length || 0
    }));
    assert(["preview-ready", "preview-unavailable", "ready"].includes(smartPreviewState.state), `smart capture preview did not settle: ${JSON.stringify(smartPreviewState)}`);
    await smartPage.evaluate(() => {
      const stale = document.createElement("div");
      stale.id = "vade-smart-capture-host";
      stale.dataset.legacyFixture = "true";
      document.documentElement.append(stale);
    });
    await smartPage.waitForFunction(() => {
      const hosts = [...document.querySelectorAll("#vade-smart-capture-host")];
      return hosts.length === 1 && hosts[0]?.dataset.legacyFixture !== "true";
    }, { timeout: 3000 });
    console.log(`smart_capture_preview=PASS ${JSON.stringify(smartPreviewState)}`);

    await smartPage.evaluate(() => document.querySelector("#vade-smart-capture-host")?.shadowRoot?.querySelector(".header-actions button:last-child")?.click());
    await new Promise((resolve) => setTimeout(resolve, 100));
    const closeDismissed = await smartPage.$eval("#vade-smart-capture-host", (host) => ({
      hidden: host.hidden,
      display: getComputedStyle(host).display,
      width: host.getBoundingClientRect().width,
      height: host.getBoundingClientRect().height
    }));
    assert(closeDismissed.hidden === true && closeDismissed.display === "none" && closeDismissed.width === 0 && closeDismissed.height === 0, `smart capture close button did not visually dismiss the bubble: ${JSON.stringify(closeDismissed)}`);
    console.log("smart_capture_close_button=PASS");

    await smartPage.evaluate((selected) => {
      const paragraph = document.querySelector("#smart-source");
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
    await smartPage.waitForFunction(() => {
      const host = document.querySelector("#vade-smart-capture-host");
      return host && !host.hidden;
    });

    await smartPage.mouse.click(1, 1);
    await new Promise((resolve) => setTimeout(resolve, 100));
    const dismissed = await smartPage.$eval("#vade-smart-capture-host", (host) => ({
      hidden: host.hidden,
      display: getComputedStyle(host).display,
      width: host.getBoundingClientRect().width,
      height: host.getBoundingClientRect().height
    }));
    assert(dismissed.hidden === true && dismissed.display === "none" && dismissed.width === 0 && dismissed.height === 0, `smart capture did not visually dismiss after outside click: ${JSON.stringify(dismissed)}`);
    console.log("smart_capture_outside_dismiss=PASS");

    await smartPage.evaluate((selected) => {
      const paragraph = document.querySelector("#smart-source");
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
    await smartPage.waitForFunction(() => {
      const host = document.querySelector("#vade-smart-capture-host");
      return host && !host.hidden && host.shadowRoot?.querySelector("button.primary")?.textContent === "Save to Vade";
    });

    const beforeSave = await popup.evaluate(async (query) => new Promise((resolve, reject) => chrome.runtime.sendMessage({ type: "library.search", query: { query, limit: 10 } }, (response) => {
      if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
      if (!response?.ok) return reject(new Error(response?.error || "library search failed"));
      resolve(response.data);
    })), smartWord);
    assert(beforeSave.total === 0, `smart capture fixture already existed before save: ${JSON.stringify(beforeSave)}`);
    await smartPage.evaluate(() => document.querySelector("#vade-smart-capture-host")?.shadowRoot?.querySelector("button.primary")?.click());
    await smartPage.waitForFunction(() => {
      const root = document.querySelector("#vade-smart-capture-host")?.shadowRoot;
      return root?.querySelector(".saved-status")?.textContent?.includes("Saved") && root?.querySelector("button.text-action")?.textContent?.includes("Open");
    });
    const savedSmart = await popup.evaluate(async (query) => new Promise((resolve, reject) => chrome.runtime.sendMessage({ type: "library.search", query: { query, limit: 10 } }, (response) => {
      if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
      if (!response?.ok) return reject(new Error(response?.error || "library search failed"));
      resolve(response.data);
    })), smartWord);
    assert(savedSmart.total === 1, `smart capture did not save exactly one vocabulary item: ${JSON.stringify(savedSmart)}`);
    assert(savedSmart.items[0]?.learning_state === "NEW", `smart capture did not preserve Save != Learn: ${JSON.stringify(savedSmart)}`);

    await smartPage.evaluate((selected) => {
      document.querySelector("#vade-smart-capture-host")?.shadowRoot?.querySelector(".header-actions button:last-child")?.click();
      const paragraph = document.querySelector("#smart-source");
      paragraph.textContent = `This context contains ${selected} as an already saved word.`;
      const node = paragraph.firstChild;
      const start = node.textContent.indexOf(selected);
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, start + selected.length);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      paragraph.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, composed: true }));
    }, word);
    await smartPage.waitForFunction((expectedMeaning) => {
      const root = document.querySelector("#vade-smart-capture-host")?.shadowRoot;
      const meta = root?.querySelector(".meta")?.textContent || "";
      const meaning = root?.querySelector(".saved-meaning")?.textContent?.trim() || "";
      return meta.includes("EN → VI") && meta.includes("Saved") && meaning === expectedMeaning && !root?.querySelector("button.saved") && root?.querySelector("button.text-action")?.textContent?.includes("Open");
    }, { timeout: 15000 }, "nghĩa kiểm thử");
    const existingSmartUI = await smartPage.$eval("#vade-smart-capture-host", (host) => ({
      meta: host.shadowRoot?.querySelector(".meta")?.textContent || "",
      meaning: host.shadowRoot?.querySelector(".saved-meaning")?.textContent || "",
      savedButtonCount: host.shadowRoot?.querySelectorAll("button.saved")?.length || 0,
      openAction: host.shadowRoot?.querySelector("button.text-action")?.textContent || ""
    }));
    console.log(`smart_capture_existing_translation=PASS ${JSON.stringify(existingSmartUI)}`);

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
