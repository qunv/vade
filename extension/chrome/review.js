const $ = (id) => document.getElementById(id);
let currentCard = null;
let reviewStartedAt = performance.now();

$("reveal").addEventListener("click", () => {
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
    showEmpty(auth.authenticated ? "No vocabulary is due right now." : "Open the vade extension and sign in first.");
    $("status").textContent = auth.authenticated ? "Up to date" : "Signed out";
    return;
  }

  reviewStartedAt = performance.now();
  $("empty").hidden = true;
  $("review-card").hidden = false;
  $("answer-area").hidden = true;
  $("ratings").hidden = true;
  $("reveal").hidden = false;
  $("prompt").textContent = currentCard.display_text || "Vocabulary";
  $("language-pair").textContent = `${currentCard.source_language || ""} → ${currentCard.translation_language || ""}`;
  const context = currentCard.context_sentence || "";
  $("context").textContent = context;
  $("context").hidden = !context;
  $("meaning").textContent = currentCard.custom_meaning || "No custom meaning saved for this item.";
  $("status").textContent = `Schedule v${currentCard.schedule_version}`;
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

