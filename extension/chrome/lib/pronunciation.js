export function speechLocale(language, preferredLocale = "en-US") {
  const code = String(language || "").toLowerCase();
  if (code === "en") return preferredLocale || "en-US";
  if (code === "vi") return "vi-VN";
  return language || "en-US";
}

export function speakText(text, language = "en", preferredLocale = "en-US", speech = globalThis.speechSynthesis) {
  return speakTextAtRate(text, language, preferredLocale, 1, speech);
}

export function speakTextAtRate(text, language = "en", preferredLocale = "en-US", rate = 1, speech = globalThis.speechSynthesis) {
  const value = String(text || "").trim();
  if (!value || !speech || typeof SpeechSynthesisUtterance === "undefined") return false;
  speech.cancel();
  const utterance = new SpeechSynthesisUtterance(value);
  utterance.lang = speechLocale(language, preferredLocale);
  utterance.rate = Math.max(0.5, Math.min(1.5, Number(rate) || 1));
  speech.speak(utterance);
  return true;
}
