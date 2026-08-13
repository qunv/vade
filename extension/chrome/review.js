import { buildReviewPresentation, formatNextReviewFeedback, formatReviewInterval, reviewEmptyMessage } from "./lib/review.js";
import { initializeTheme } from "./lib/theme.js";
import { getI18n, initializeI18n } from "./lib/i18n.js";

await initializeI18n({ onChange: () => location.reload() });
await initializeTheme();

const $ = (id) => document.getElementById(id);
const t = (key, params = {}) => getI18n().t(key, params);
const tp = (key, count, params = {}) => getI18n().plural(key, count, params);
let currentCard = null;
let currentSession = null;
let reviewStartedAt = performance.now();
let firstExposure = false;
let hintUsed = false;
let learningPreferences = null;
let currentPresentation = null;

$("back-home").addEventListener("click", goHome);
$("empty-home").addEventListener("click", goHome);
$("summary-home").addEventListener("click", goHome);
$("speak").addEventListener("click", speakCurrentWord);
$("hint").addEventListener("click", revealHint);
$("reveal").addEventListener("click", revealOrStartRecall);
$("study-more").addEventListener("click", async () => {
  setBusy(true);
  try {
    await send("review.session.reset");
    await loadCard();
  } finally { setBusy(false); }
});

$("sync").addEventListener("click", async () => {
  setBusy(true);
  try {
    await send("review.sync");
    await send("review.session.reset");
    await loadCard();
  } catch (error) {
    showMessage(error.message || String(error), "error");
  } finally { setBusy(false); }
});

document.addEventListener("keydown", (event) => {
  if (event.repeat) return;
  if (event.key === "Escape") { event.preventDefault(); goHome(); return; }
  if (event.key.toLowerCase() === "p" && !$("speak").hidden) { event.preventDefault(); speakCurrentWord(); return; }
  if (!$("review-card").hidden && event.key.toLowerCase() === "h" && !$("hint").disabled) {
    event.preventDefault(); revealHint(); return;
  }
  if (!$("review-card").hidden && !$("reveal").hidden && (event.code === "Space" || event.key === " ")) {
    event.preventDefault(); $("reveal").click(); return;
  }
  if (!$("ratings").hidden && /^[1-4]$/.test(event.key)) {
    event.preventDefault(); document.querySelector(`[data-rating="${event.key}"]`)?.click();
  }
});

for (const button of document.querySelectorAll("[data-rating]")) {
  button.addEventListener("click", async () => {
    const rating = Number(button.dataset.rating);
    const durationMs = Math.round(performance.now() - reviewStartedAt);
    setBusy(true); showMessage("");
    try {
      const result = await send("review.answer", {
        rating, durationMs,
        responseData: { hint_used: hintUsed, first_exposure: Boolean(currentCard?.is_new) }
      });
      if (result.failed) {
        showMessage(t("review.answerFailed"), "error");
      } else if (result.conflict) {
        showMessage(t("review.reconciled"), "success");
      } else if (result.queued) {
        showMessage(t("review.savedOffline"), "success");
      } else {
        showMessage(formatNextReviewFeedback(result.review, rating), "success");
      }
      if (result.sessionCompleted) await showSummary();
      else await loadCard();
    } catch (error) {
      showMessage(error.message || String(error), "error");
    } finally { setBusy(false); }
  });
}

await loadCard();

async function loadCard() {
  hideAllPanels();
  if (!learningPreferences) learningPreferences = await send("learning.preferences.get").catch(() => ({}));
  currentCard = await send("review.current");
  currentSession = await send("review.session.status");
  updateProgress(currentSession);
  if (!currentCard) {
    const summary = await send("review.session.summary");
    if (summary?.total) { renderSummary(summary); return; }
    const auth = await send("auth.status");
    showEmpty(reviewEmptyMessage(currentSession?.source, auth.authenticated));
    return;
  }

  reviewStartedAt = performance.now();
  hintUsed = false;
  firstExposure = Boolean(currentCard.is_new);
  currentPresentation = buildReviewPresentation(currentCard);
  $("review-card").hidden = false;
  $("answer-area").hidden = !firstExposure;
  $("ratings").hidden = true;
  $("recall-actions").hidden = false;
  $("reveal").hidden = false;
  $("hint-copy").hidden = true;
  $("hint").disabled = false;
  const localizedMode = reviewModeLabel(currentPresentation.type);
  const localizedKind = cardTypeLabel(currentPresentation.type);
  $("review-mode").textContent = firstExposure ? t("review.learnPrefix", { mode: localizedMode }) : localizedMode;
  $("card-kind").textContent = firstExposure ? t("review.newKind", { kind: localizedKind }) : localizedKind;
  $("reveal-label").textContent = firstExposure ? t("review.tryRecall") : t("review.revealAnswer");
  $("prompt").textContent = currentPresentation.prompt;
  $("phonetic").textContent = currentCard.phonetic || "";
  const canSpeakNow = firstExposure || currentPresentation.canPronounceBeforeReveal;
  $("speak").hidden = !currentCard.display_text || !canSpeakNow;
  $("phonetic").hidden = !currentCard.phonetic || !canSpeakNow;
  $("language-pair").textContent = reviewDirectionLabel(currentCard, currentPresentation);
  $("answer-label").textContent = reviewAnswerLabel(currentPresentation.type);
  $("meaning").textContent = currentPresentation.answer;
  $("example").textContent = currentCard.example_sentence || "";
  $("example").hidden = !currentCard.example_sentence;
  $("example-translation").textContent = currentCard.example_translation || "";
  $("example-translation").hidden = !currentCard.example_translation;
  $("status").textContent = firstExposure ? t("review.newWord") : t("review.kindReview");
  if (firstExposure) revealHint(true);
  if (learningPreferences?.auto_play_pronunciation && canSpeakNow) speakCurrentWord();
  await loadPreviews();
}

function revealOrStartRecall() {
  if (firstExposure) {
    firstExposure = false;
    hintUsed = false;
    $("answer-area").hidden = true;
    $("hint-copy").hidden = true;
    $("hint").disabled = false;
    $("review-mode").textContent = reviewModeLabel(currentPresentation.type);
    $("reveal-label").textContent = t("review.revealAnswer");
    $("speak").hidden = !currentPresentation.canPronounceBeforeReveal;
    $("phonetic").hidden = !currentPresentation.canPronounceBeforeReveal || !currentCard.phonetic;
    reviewStartedAt = performance.now();
    return;
  }
  $("answer-area").hidden = false;
  $("ratings").hidden = false;
  $("recall-actions").hidden = true;
  $("speak").hidden = !currentCard?.display_text;
  $("phonetic").hidden = !currentCard?.phonetic;
}

function revealHint(firstExposureOnly = false) {
  if (!currentCard) return;
  $("hint-copy").textContent = reviewHint(currentCard, currentPresentation);
  $("hint-copy").hidden = false;
  $("hint").disabled = true;
  if (!firstExposureOnly) hintUsed = true;
}

async function loadPreviews() {
  for (const el of document.querySelectorAll("[data-preview]")) el.textContent = "—";
  try {
    const previews = await send("review.previews", { cardId: currentCard.card_id });
    const now = Date.now();
    for (const preview of previews || []) {
      const el = document.querySelector(`[data-preview="${preview.rating}"]`);
      if (el) el.textContent = formatReviewInterval(preview, now);
    }
  } catch {
    // Preview failure never blocks a review; the scored transition remains server authoritative.
  }
}

async function showSummary() {
  currentCard = null;
  const summary = await send("review.session.summary");
  if (summary) renderSummary(summary); else showEmpty(t("review.sessionCompleteMessage"));
}

function renderSummary(summary) {
  hideAllPanels();
  $("summary").hidden = false;
  $("progress").textContent = `${summary.total}/${summary.total}`;
  $("progress-bar").style.width = "100%";
  const seconds = Math.round((summary.durationMs || 0) / 1000);
  const cards = tp("review.summary.cardsCompleted", summary.total);
  const newPart = summary.newIntroduced ? ` · ${t("review.summaryNew", { count: summary.newIntroduced })}` : "";
  const hintPart = summary.hintsUsed ? ` · ${t("review.summaryHints", { count: summary.hintsUsed })}` : "";
  $("summary-copy").textContent = t("review.summaryLine", { cards, newPart, hintPart, duration: formatDuration(seconds) });
  const stats = [
    [summary.again || 0, t("rating.again")], [summary.hard || 0, t("rating.hard")],
    [summary.good || 0, t("rating.good")], [summary.easy || 0, t("rating.easy")]
  ];
  $("summary-stats").innerHTML = stats.map(([value,label]) => `<div class="summary-stat"><strong>${value}</strong><small>${label}</small></div>`).join("");
  $("status").textContent = t("review.complete");
}

function showEmpty(message) {
  hideAllPanels();
  $("empty").hidden = false;
  $("empty-message").textContent = message;
  $("status").textContent = t("review.upToDate");
  $("progress").textContent = t("review.zeroCards");
  $("progress-bar").style.width = "0";
}

function hideAllPanels() {
  $("review-card").hidden = true;
  $("empty").hidden = true;
  $("summary").hidden = true;
}

function updateProgress(session) {
  if (!session?.total) { $("progress").textContent = t("review.zeroCards"); $("progress-bar").style.width = "0"; return; }
  $("progress").textContent = `${session.current}/${session.total}`;
  $("progress-bar").style.width = `${Math.min(100, Math.round((session.index / session.total) * 100))}%`;
}

function speakCurrentWord() {
  if (!currentCard?.display_text || !globalThis.speechSynthesis) return;
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(currentCard.display_text);
  utterance.lang = currentCard.source_language === "en" ? (learningPreferences?.preferred_pronunciation_locale || "en-US") : currentCard.source_language || "en-US";
  speechSynthesis.speak(utterance);
}

function reviewDirectionLabel(card, presentation) {
  const source = String(card?.source_language || "").toUpperCase();
  const target = String(card?.translation_language || "").toUpperCase();
  if (presentation?.direction === "reverse") return `${target} → ${source}`;
  if (presentation?.direction === "context") return t("review.directionContext", { source });
  return `${source} → ${target}`;
}

function cardTypeLabel(type) {
  if (type === "RECALL_TERM") return t("review.cardProductive");
  if (type === "CLOZE") return t("review.cardCloze");
  return t("review.cardMeaning");
}

function reviewModeLabel(type) {
  if (type === "RECALL_TERM") return t("review.modeRecallTerm");
  if (type === "CLOZE") return t("review.modeCloze");
  return t("review.modeRecallMeaning");
}

function reviewAnswerLabel(type) {
  if (type === "RECALL_TERM") return t("review.answerEnglishTerm");
  if (type === "CLOZE") return t("review.answerMissingTerm");
  return t("review.answerMeaningLabel");
}

function reviewHint(card, presentation) {
  const partOfSpeech = String(card?.part_of_speech || "").trim();
  if (partOfSpeech) return partOfSpeech;
  if (presentation?.type === "RECALL_TERM") return t("review.hintRecallTerm");
  if (presentation?.type === "CLOZE") return t("review.hintCloze");
  const context = String(card?.context_sentence || "").trim();
  return context || t("review.hintMeaning");
}

function goHome() { location.href = chrome.runtime.getURL("app.html#/home"); }
function formatDuration(seconds) {
  if (seconds < 60) return t("time.secondsShort", { value: getI18n().formatNumber(seconds) });
  return t("time.durationMinutesSeconds", { minutes: getI18n().formatNumber(Math.floor(seconds / 60)), seconds: getI18n().formatNumber(seconds % 60) });
}
function send(type, payload = {}) { return new Promise((resolve,reject) => chrome.runtime.sendMessage({type,...payload}, (response) => { if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message)); if (!response?.ok) return reject(new Error(response?.error || "Extension request failed")); resolve(response.data); })); }
function setBusy(busy) { for (const button of document.querySelectorAll("button")) button.disabled = busy; }
function showMessage(message, kind = "") { $("message").textContent = message; $("message").className = `toast${kind ? ` ${kind}` : ""}`; }
