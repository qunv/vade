import { buildReviewPresentation, formatNextReviewFeedback, formatReviewInterval, reviewEmptyMessage } from "./lib/review.js";
import { initializeTheme } from "./lib/theme.js";
import { initializeI18n } from "./lib/i18n.js";

await initializeI18n({ onChange: () => location.reload() });
await initializeTheme();

const $ = (id) => document.getElementById(id);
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
        showMessage("The answer could not be applied. Check sync and try again.", "error");
      } else if (result.conflict) {
        showMessage("This card changed on another device; Vade reconciled the server schedule.", "success");
      } else if (result.queued) {
        showMessage("Answer saved offline. It will sync automatically.", "success");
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
  $("review-mode").textContent = firstExposure ? `Learn · ${currentPresentation.mode}` : currentPresentation.mode;
  $("card-kind").textContent = firstExposure ? `New · ${cardTypeLabel(currentPresentation.type)}` : cardTypeLabel(currentPresentation.type);
  $("reveal-label").textContent = firstExposure ? "Try to recall" : "Reveal answer";
  $("prompt").textContent = currentPresentation.prompt;
  $("phonetic").textContent = currentCard.phonetic || "";
  const canSpeakNow = firstExposure || currentPresentation.canPronounceBeforeReveal;
  $("speak").hidden = !currentCard.display_text || !canSpeakNow;
  $("phonetic").hidden = !currentCard.phonetic || !canSpeakNow;
  $("language-pair").textContent = reviewDirectionLabel(currentCard, currentPresentation);
  $("answer-label").textContent = currentPresentation.answerLabel;
  $("meaning").textContent = currentPresentation.answer;
  $("example").textContent = currentCard.example_sentence || "";
  $("example").hidden = !currentCard.example_sentence;
  $("example-translation").textContent = currentCard.example_translation || "";
  $("example-translation").hidden = !currentCard.example_translation;
  $("status").textContent = firstExposure ? "New word" : "Review";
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
    $("review-mode").textContent = currentPresentation.mode;
    $("reveal-label").textContent = "Reveal answer";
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
  $("hint-copy").textContent = currentPresentation?.hint || "No additional hint is available for this card.";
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
  if (summary) renderSummary(summary); else showEmpty("Study session complete.");
}

function renderSummary(summary) {
  hideAllPanels();
  $("summary").hidden = false;
  $("progress").textContent = `${summary.total}/${summary.total}`;
  $("progress-bar").style.width = "100%";
  const seconds = Math.round((summary.durationMs || 0) / 1000);
  $("summary-copy").textContent = `${summary.total} ${summary.total === 1 ? "card" : "cards"} completed${summary.newIntroduced ? ` · ${summary.newIntroduced} new` : ""}${summary.hintsUsed ? ` · ${summary.hintsUsed} hints` : ""} in ${formatDuration(seconds)}.`;
  const stats = [
    [summary.again || 0, "Again"], [summary.hard || 0, "Hard"],
    [summary.good || 0, "Good"], [summary.easy || 0, "Easy"]
  ];
  $("summary-stats").innerHTML = stats.map(([value,label]) => `<div class="summary-stat"><strong>${value}</strong><small>${label}</small></div>`).join("");
  $("status").textContent = "Complete";
}

function showEmpty(message) {
  hideAllPanels();
  $("empty").hidden = false;
  $("empty-message").textContent = message;
  $("status").textContent = "Up to date";
  $("progress").textContent = "0 cards";
  $("progress-bar").style.width = "0";
}

function hideAllPanels() {
  $("review-card").hidden = true;
  $("empty").hidden = true;
  $("summary").hidden = true;
}

function updateProgress(session) {
  if (!session?.total) { $("progress").textContent = "0 cards"; $("progress-bar").style.width = "0"; return; }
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
  if (presentation?.direction === "context") return `${source} context → ${source}`;
  return `${source} → ${target}`;
}

function cardTypeLabel(type) {
  if (type === "RECALL_TERM") return "Productive recall";
  if (type === "CLOZE") return "Context cloze";
  return "Meaning recall";
}

function goHome() { location.href = chrome.runtime.getURL("app.html#/home"); }
function formatDuration(seconds) { if (seconds < 60) return `${seconds}s`; return `${Math.floor(seconds/60)}m ${seconds%60}s`; }
function send(type, payload = {}) { return new Promise((resolve,reject) => chrome.runtime.sendMessage({type,...payload}, (response) => { if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message)); if (!response?.ok) return reject(new Error(response?.error || "Extension request failed")); resolve(response.data); })); }
function setBusy(busy) { for (const button of document.querySelectorAll("button")) button.disabled = busy; }
function showMessage(message, kind = "") { $("message").textContent = message; $("message").className = `toast${kind ? ` ${kind}` : ""}`; }
