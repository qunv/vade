const $ = (id) => document.getElementById(id);
let currentCard = null;
let reviewStartedAt = performance.now();
let firstExposure = false;

$("speak").addEventListener("click", () => speakCurrentWord());

$("reveal").addEventListener("click", () => {
  if (firstExposure) {
    firstExposure = false;
    $("answer-area").hidden = true;
    $("ratings").hidden = true;
    $("reveal-label").textContent = "Reveal answer";
    $("review-mode").textContent = "Recall the meaning";
    reviewStartedAt = performance.now();
    return;
  }
  $("answer-area").hidden = false;
  $("ratings").hidden = false;
  $("reveal").hidden = true;
});


document.addEventListener("keydown", (event) => {
  if (event.repeat) return;
  if (!$("review-card").hidden && !$("reveal").hidden && (event.code === "Space" || event.key === " ")) {
    event.preventDefault();
    $("reveal").click();
    return;
  }
  if (!$("ratings").hidden && /^[1-4]$/.test(event.key)) {
    event.preventDefault();
    document.querySelector(`[data-rating="${event.key}"]`)?.click();
  }
});

for (const button of document.querySelectorAll("[data-rating]")) {
  button.addEventListener("click", async () => {
    const rating = Number(button.dataset.rating);
    const durationMs = Math.round(performance.now() - reviewStartedAt);
    setBusy(true);
    showMessage("");
    try {
      const result = await send("review.answer", { rating, durationMs });
      if (result.queued) {
        showMessage("Answer saved offline. vade will sync it when the API is reachable.", "success");
        showEmpty("Review queued for sync.");
        return;
      }
      if (result.conflict) {
        showMessage("This card was already reviewed on another device. vade loaded the latest schedule.", "success");
      } else if (result.failed) {
        showMessage("The answer could not be applied. Check the sync status and try again.", "error");
      } else {
        showMessage("Review saved.", "success");
      }
      await loadCard();
    } catch (error) {
      showMessage(error.message || String(error), "error");
    } finally {
      setBusy(false);
    }
  });
}

$("sync").addEventListener("click", async () => {
  setBusy(true);
  try {
    await send("review.sync");
    await loadCard();
  } catch (error) {
    showMessage(error.message || String(error), "error");
  } finally {
    setBusy(false);
  }
});

await loadCard();

async function loadCard() {
  currentCard = await send("review.current");
  if (!currentCard) {
    const auth = await send("auth.status");
    showEmpty(auth.authenticated ? "No reviews are due and no new words are available today." : "Open the vade extension and sign in first.");
    $("status").textContent = auth.authenticated ? "Up to date" : "Signed out";
    return;
  }

  reviewStartedAt = performance.now();
  $("empty").hidden = true;
  $("review-card").hidden = false;
  firstExposure = Boolean(currentCard.is_new);
  $("answer-area").hidden = !firstExposure;
  $("ratings").hidden = true;
  $("reveal").hidden = false;
  $("review-mode").textContent = firstExposure ? "Learn this word" : "Recall the meaning";
  $("reveal-label").textContent = firstExposure ? "Try to recall" : "Reveal answer";
  $("prompt").textContent = currentCard.display_text || "Vocabulary";
  $("phonetic").textContent = currentCard.phonetic || "";
  $("speak").hidden = !currentCard.display_text;
  $("language-pair").textContent = `${currentCard.source_language || ""} → ${currentCard.translation_language || ""}`;
  const context = currentCard.context_sentence || "";
  $("context").textContent = context;
  $("context").hidden = !context;
  $("meaning").textContent = currentCard.custom_meaning || currentCard.primary_meaning || "Meaning is still being enriched.";
  $("example").textContent = currentCard.example_sentence || "";
  $("example").hidden = !currentCard.example_sentence;
  $("example-translation").textContent = currentCard.example_translation || "";
  $("example-translation").hidden = !currentCard.example_translation;
  $("status").textContent = currentCard.is_new ? "New word" : `Schedule v${currentCard.schedule_version}`;
}

function speakCurrentWord() {
  if (!currentCard?.display_text || !globalThis.speechSynthesis) return;
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(currentCard.display_text);
  utterance.lang = currentCard.source_language === "en" ? "en-US" : currentCard.source_language || "en-US";
  speechSynthesis.speak(utterance);
}

function showEmpty(message) {
  currentCard = null;
  $("review-card").hidden = true;
  $("empty").hidden = false;
  $("empty-message").textContent = message;
}

function send(type, payload = {}) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type, ...payload }, (response) => {
      if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
      if (!response?.ok) return reject(new Error(response?.error || "Extension request failed"));
      resolve(response.data);
    });
  });
}

function setBusy(busy) {
  for (const button of document.querySelectorAll("button")) button.disabled = busy;
}

function showMessage(message, kind = "") {
  $("message").textContent = message;
  $("message").className = `toast${kind ? ` ${kind}` : ""}`;
}

