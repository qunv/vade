import { getI18n } from "./i18n.js";
import { practiceEvent, rankByMistakes } from "./learning-signals.js";
import { speakTextAtRate } from "./pronunciation.js";

const text = (en, vi) => Object.freeze({ en, vi });

export const MINIMAL_PAIR_DRILLS = Object.freeze([
  { id: "i-short-i-long", left: { word: "ship", ipa: "/ʃɪp/" }, right: { word: "sheep", ipa: "/ʃiːp/" }, answer: "ship", focus: text("/ɪ/ vs /iː/ — relaxed short vowel vs longer tenser vowel", "/ɪ/ và /iː/ — âm ngắn thả lỏng so với âm dài căng hơn") },
  { id: "u-short-u-long", left: { word: "full", ipa: "/fʊl/" }, right: { word: "fool", ipa: "/fuːl/" }, answer: "fool", focus: text("/ʊ/ vs /uː/ — short central-back vowel vs longer rounded vowel", "/ʊ/ và /uː/ — âm ngắn phía sau so với âm dài tròn môi") },
  { id: "theta-s", left: { word: "thin", ipa: "/θɪn/" }, right: { word: "sin", ipa: "/sɪn/" }, answer: "thin", focus: text("/θ/ vs /s/ — tongue between teeth vs tongue behind the teeth", "/θ/ và /s/ — lưỡi giữa răng so với lưỡi ở sau răng") },
  { id: "eth-z", left: { word: "then", ipa: "/ðen/" }, right: { word: "zen", ipa: "/zen/" }, answer: "zen", focus: text("/ð/ vs /z/ — voiced dental fricative vs voiced alveolar fricative", "/ð/ và /z/ — âm xát hữu thanh ở răng so với âm xát hữu thanh sau lợi") },
  { id: "f-v", left: { word: "fan", ipa: "/fæn/" }, right: { word: "van", ipa: "/væn/" }, answer: "van", focus: text("/f/ vs /v/ — same lip/teeth position; only /v/ adds voice", "/f/ và /v/ — cùng vị trí môi/răng; chỉ /v/ rung dây thanh") },
  { id: "l-r", left: { word: "light", ipa: "/laɪt/" }, right: { word: "right", ipa: "/raɪt/" }, answer: "right", focus: text("/l/ vs /r/ — tongue touches the ridge for /l/ but not for English /r/", "/l/ và /r/ — lưỡi chạm lợi với /l/ nhưng không chạm với /r/ tiếng Anh") },
  { id: "ch-j", left: { word: "cheap", ipa: "/tʃiːp/" }, right: { word: "jeep", ipa: "/dʒiːp/" }, answer: "jeep", focus: text("/tʃ/ vs /dʒ/ — same affricate shape; /dʒ/ is voiced", "/tʃ/ và /dʒ/ — cùng cách tạo âm tắc-xát; /dʒ/ hữu thanh") },
  { id: "s-sh", left: { word: "sip", ipa: "/sɪp/" }, right: { word: "ship", ipa: "/ʃɪp/" }, answer: "ship", focus: text("/s/ vs /ʃ/ — air is narrower and farther forward for /s/", "/s/ và /ʃ/ — luồng hơi của /s/ hẹp và ở phía trước hơn") }
]);

export const DICTATION_DRILLS = Object.freeze([
  { id: "articles-office", sentence: "She works at the office on Fridays.", skill: "articles", hint: text("Listen for small function words, not just the stressed content words.", "Hãy nghe cả các từ chức năng nhỏ, không chỉ những từ được nhấn mạnh.") },
  { id: "present-perfect-since", sentence: "I've lived here since twenty twenty-one.", skill: "present-perfect", hint: text("Listen for the contracted auxiliary before lived.", "Chú ý trợ động từ rút gọn trước lived.") },
  { id: "weak-forms-can", sentence: "I can meet you after work.", skill: "weak-forms", hint: text("Can is often reduced in a normal sentence; the main stress falls elsewhere.", "Can thường được đọc yếu trong câu bình thường; trọng âm chính nằm ở từ khác.") },
  { id: "past-ed", sentence: "We finished the project yesterday.", skill: "past-endings", hint: text("The -ed ending is short; listen for the final consonant cluster.", "Đuôi -ed rất ngắn; hãy nghe cụm phụ âm cuối.") },
  { id: "linking-an", sentence: "Take an umbrella if it rains.", skill: "linking", hint: text("Take an links smoothly, so the word boundary may be hard to hear.", "Take an nối liền mượt nên ranh giới giữa hai từ có thể khó nghe.") },
  { id: "going-to", sentence: "We're going to leave in ten minutes.", skill: "future-going-to", hint: text("Focus on the whole chunk going to, not isolated spelling.", "Hãy nghe cả cụm going to thay vì cố tách từng chữ.") },
  { id: "there-are", sentence: "There are a few seats near the window.", skill: "quantifiers", hint: text("There are and a few contain several weak, short syllables.", "There are và a few có nhiều âm tiết ngắn, đọc nhẹ.") },
  { id: "reported-speech", sentence: "She said she would call me later.", skill: "reported-speech", hint: text("Listen for would between the two stressed content chunks.", "Hãy nghe would nằm giữa hai cụm nội dung được nhấn.") }
]);

export const SHADOWING_DRILLS = Object.freeze([
  { id: "daily-plan", sentence: "I'm going to finish this first, and then I'll call you back.", chunks: ["I'm going to finish this first", "and then", "I'll call you back"], focus: text("Keep the thought groups smooth; don't give every word equal stress.", "Giữ các cụm ý liền mạch; đừng nhấn đều mọi từ.") },
  { id: "present-perfect", sentence: "I've been working on this since Monday, so I'm nearly done.", chunks: ["I've been working on this", "since Monday", "so I'm nearly done"], focus: text("Reduce have in I've and keep been unstressed inside the first chunk.", "Rút gọn have trong I've và đọc nhẹ been ở cụm đầu.") },
  { id: "opinion", sentence: "I don't completely agree, but I can see why you think that.", chunks: ["I don't completely agree", "but I can see", "why you think that"], focus: text("Let agree and see carry the main stress; function words stay lighter.", "Để agree và see mang trọng âm chính; các từ chức năng đọc nhẹ hơn.") },
  { id: "conditional", sentence: "If I had more time, I'd probably learn another language.", chunks: ["If I had more time", "I'd probably learn", "another language"], focus: text("Use a small pause after the if-clause and keep I'd compact.", "Ngắt nhẹ sau mệnh đề if và đọc I'd gọn.") },
  { id: "request", sentence: "Could you send me the details when you get a chance?", chunks: ["Could you send me the details", "when you get a chance"], focus: text("Could you often links as one rhythm unit in natural speech.", "Could you thường nối thành một đơn vị nhịp trong lời nói tự nhiên.") },
  { id: "news-style", sentence: "The company has announced a new policy for remote work.", chunks: ["The company has announced", "a new policy", "for remote work"], focus: text("Keep company and announced prominent while has stays weak.", "Nhấn company và announced, còn has đọc nhẹ.") }
]);

let listeningState = { mode: "pairs", index: 0, selected: "", answered: false, correct: 0, total: 0, dictationAnswer: "", dictationChecked: false, shadowStep: 0, shadowSelf: "" };
let listeningMistakes = [];

export async function renderListeningLab({ content, send, preferredLocale = "en-US" }) {
  const t = (key, params = {}) => getI18n().t(key, params);
  const locale = getI18n().locale;
  listeningMistakes = (await send?.("practice.mistakes", { query: { domain: "LISTENING", limit: 50 } }).catch(() => ({ items: [] })))?.items || [];
  content.innerHTML = listeningHTML(t, locale, preferredLocale);
  bindListening(content, send, t, locale, preferredLocale);
}

function listeningHTML(t, locale, preferredLocale) {
  return `<section class="listening-lab" aria-labelledby="listening-title">
    <header class="ipa-section-head"><div><span class="eyebrow">${t("listening.eyebrow")}</span><h2 id="listening-title">${t("listening.title")}</h2><p>${t("listening.description")}</p></div><span class="ipa-accent-note"><svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#volume"></use></svg>${t("listening.voice", { locale: preferredLocale })}</span></header>
    <div class="listening-mode-tabs" role="tablist" aria-label="${escapeText(t("listening.modeA11y"))}">
      ${[["pairs","listening.minimalPairs"],["dictation","listening.dictation"],["shadow","listening.shadowing"]].map(([mode,key]) => `<button type="button" role="tab" class="listening-mode-tab ${listeningState.mode === mode ? "active" : ""}" data-listening-mode="${mode}" aria-selected="${listeningState.mode === mode}">${t(key)}</button>`).join("")}
    </div>
    <div id="listening-stage">${listeningStage(t, locale)}</div>
    <p id="listening-audio-status" class="sr-only" role="status" aria-live="polite"></p>
  </section>`;
}

function listeningStage(t, locale) {
  if (listeningState.mode === "dictation") return dictationHTML(t, locale);
  if (listeningState.mode === "shadow") return shadowingHTML(t, locale);
  return pairHTML(t, locale);
}

function pairHTML(t, locale) {
  const deck = rankedPairs();
  if (listeningState.index >= deck.length) listeningState.index = 0;
  const item = deck[listeningState.index];
  const choices = [item.left, item.right];
  return `<article class="listening-card listening-pair-card">
    ${practiceMeta(t, deck.length)}
    <div class="listening-prompt"><span class="eyebrow">${t("listening.hearContrast")}</span><h3>${t("listening.whichWord")}</h3><p>${escapeText(localize(item.focus, locale))}</p><button type="button" class="listening-play primary" data-listening-speak="${escapeText(item.answer)}"><svg class="ui-icon" aria-hidden="true"><use href="icons.svg#volume"></use></svg>${t("listening.play")}</button></div>
    <div class="listening-pair-choices">${choices.map((choice) => choiceButton(choice.word, `${choice.word} ${choice.ipa}`, item.answer, t)).join("")}</div>
    ${listeningState.answered ? feedbackHTML(listeningState.selected === item.answer, `${item.answer} ${item.answer === item.left.word ? item.left.ipa : item.right.ipa}`, localize(item.focus, locale), t) : ""}
  </article>`;
}

function dictationHTML(t, locale) {
  const deck = rankedDictation();
  if (listeningState.index >= deck.length) listeningState.index = 0;
  const item = deck[listeningState.index];
  const comparison = listeningState.dictationChecked ? compareDictation(listeningState.dictationAnswer, item.sentence) : null;
  return `<article class="listening-card listening-dictation-card">
    ${practiceMeta(t, deck.length)}
    <div class="listening-prompt"><span class="eyebrow">${t("listening.dictation")}</span><h3>${t("listening.typeWhatYouHear")}</h3><p>${escapeText(localize(item.hint, locale))}</p><button type="button" class="listening-play primary" data-listening-speak="${escapeText(item.sentence)}"><svg class="ui-icon" aria-hidden="true"><use href="icons.svg#volume"></use></svg>${t("listening.playSentence")}</button></div>
    <form id="dictation-form" class="dictation-form"><label for="dictation-answer">${t("listening.yourSentence")}</label><textarea id="dictation-answer" rows="3" autocomplete="off" spellcheck="false" ${listeningState.dictationChecked ? "disabled" : ""}>${escapeText(listeningState.dictationAnswer)}</textarea>${!listeningState.dictationChecked ? `<button class="primary" type="submit">${t("listening.checkDictation")}</button>` : ""}</form>
    ${comparison ? dictationFeedback(item, comparison, t, locale) : ""}
  </article>`;
}

function shadowingHTML(t, locale) {
  const item = SHADOWING_DRILLS[listeningState.index % SHADOWING_DRILLS.length];
  const revealed = listeningState.shadowStep >= 1;
  const repeated = listeningState.shadowStep >= 2;
  return `<article class="listening-card shadowing-card">
    <div class="listening-practice-meta"><span>${t("listening.shadowStep", { current: Math.min(3, listeningState.shadowStep + 1) })}</span><span>${t("listening.unscored")}</span></div>
    <div class="listening-prompt"><span class="eyebrow">${t("listening.shadowing")}</span><h3>${listeningState.shadowStep === 0 ? t("listening.listenFirst") : listeningState.shadowStep === 1 ? t("listening.copyRhythm") : t("listening.selfCheck")}</h3><p>${escapeText(localize(item.focus, locale))}</p><div class="shadow-audio-actions"><button type="button" class="primary" data-listening-speak="${escapeText(item.sentence)}"><svg class="ui-icon" aria-hidden="true"><use href="icons.svg#volume"></use></svg>${t("listening.normalSpeed")}</button><button type="button" class="secondary" data-listening-slow="${escapeText(item.sentence)}"><svg class="ui-icon" aria-hidden="true"><use href="icons.svg#volume"></use></svg>${t("listening.slowSpeed")}</button></div></div>
    ${revealed ? `<div class="shadow-chunks" aria-label="${escapeText(t("listening.thoughtGroups"))}">${item.chunks.map((chunk) => `<span>${escapeText(chunk)}</span>`).join('<i aria-hidden="true">/</i>')}</div>` : `<button type="button" class="secondary shadow-reveal" id="shadow-reveal">${t("listening.revealChunks")}</button>`}
    ${revealed && !repeated ? `<button type="button" class="primary shadow-repeat" id="shadow-repeated">${t("listening.iRepeated")}</button>` : ""}
    ${repeated ? `<div class="shadow-self-check" role="group" aria-label="${escapeText(t("listening.selfCheck"))}"><p>${t("listening.selfCheckCopy")}</p><div><button type="button" class="secondary" data-shadow-self="hard">${t("listening.stillHard")}</button><button type="button" class="primary" data-shadow-self="clear">${t("listening.feltClear")}</button></div></div>` : ""}
    ${listeningState.shadowSelf ? `<div class="listening-feedback ${listeningState.shadowSelf === "clear" ? "correct" : "neutral"}" role="status"><strong>${listeningState.shadowSelf === "clear" ? t("listening.goodRepeat") : t("listening.keepContrast")}</strong><p>${escapeText(localize(item.focus, locale))}</p><button type="button" class="primary" id="listening-next">${t("listening.next")}</button></div>` : ""}
  </article>`;
}

function practiceMeta(t, total) {
  return `<div class="listening-practice-meta"><span>${t("listening.question", { current: listeningState.index + 1, total })}</span><span>${t("listening.session", { correct: listeningState.correct, answered: listeningState.total })}</span></div>`;
}

function choiceButton(value, label, answer, t) {
  const selected = listeningState.selected === value;
  const correct = listeningState.answered && value === answer;
  const wrong = listeningState.answered && selected && value !== answer;
  return `<button type="button" class="listening-choice${correct ? " correct" : wrong ? " incorrect" : listeningState.answered ? " dimmed" : ""}" data-listening-answer="${escapeText(value)}" ${listeningState.answered ? "disabled" : ""}><strong>${escapeText(label)}</strong>${correct ? `<small>${t("listening.correct")}</small>` : wrong ? `<small>${t("listening.notQuite")}</small>` : ""}</button>`;
}

function feedbackHTML(correct, answer, explanation, t) {
  return `<div class="listening-feedback ${correct ? "correct" : "incorrect"}" role="status"><span>${correct ? t("listening.correct") : t("listening.notQuite")}</span><strong>${escapeText(answer)}</strong><p>${escapeText(explanation)}</p><button type="button" class="primary" id="listening-next">${t("listening.next")}</button></div>`;
}

function dictationFeedback(item, comparison, t, locale) {
  return `<div class="dictation-feedback ${comparison.correct ? "correct" : "incorrect"}" role="status"><span>${comparison.correct ? t("listening.correct") : t("listening.notQuite")}</span><strong>${escapeText(item.sentence)}</strong>${comparison.correct ? `<p>${t("listening.dictationExact")}</p>` : `<div class="dictation-token-row" aria-label="${escapeText(t("listening.dictationCompare"))}">${comparison.tokens.map((token) => `<span class="${token.match ? "match" : "miss"}">${escapeText(token.expected)}</span>`).join(" ")}</div><p>${escapeText(localize(item.hint, locale))}</p>`}<button type="button" class="primary" id="listening-next">${t("listening.next")}</button></div>`;
}

function bindListening(content, send, t, locale, preferredLocale) {
  for (const button of content.querySelectorAll("[data-listening-mode]")) button.addEventListener("click", () => { listeningState = { ...listeningState, mode: button.dataset.listeningMode, index: 0, selected: "", answered: false, dictationAnswer: "", dictationChecked: false, shadowStep: 0, shadowSelf: "" }; rerender(content, send, t, locale, preferredLocale); });
  bindListeningStage(content, send, t, locale, preferredLocale);
}

function bindListeningStage(content, send, t, locale, preferredLocale) {
  for (const button of content.querySelectorAll("[data-listening-speak]")) button.addEventListener("click", () => play(button.dataset.listeningSpeak, 1, preferredLocale, t));
  for (const button of content.querySelectorAll("[data-listening-slow]")) button.addEventListener("click", () => play(button.dataset.listeningSlow, .78, preferredLocale, t));
  for (const button of content.querySelectorAll("[data-listening-answer]")) button.addEventListener("click", () => answerPair(button.dataset.listeningAnswer, content, send, t, locale, preferredLocale));
  content.querySelector("#dictation-form")?.addEventListener("submit", (event) => { event.preventDefault(); checkDictation(content, send, t, locale, preferredLocale); });
  content.querySelector("#shadow-reveal")?.addEventListener("click", () => { listeningState.shadowStep = 1; rerender(content, send, t, locale, preferredLocale); });
  content.querySelector("#shadow-repeated")?.addEventListener("click", () => { listeningState.shadowStep = 2; rerender(content, send, t, locale, preferredLocale); });
  for (const button of content.querySelectorAll("[data-shadow-self]")) button.addEventListener("click", () => selfCheckShadow(button.dataset.shadowSelf, content, send, t, locale, preferredLocale));
  content.querySelector("#listening-next")?.addEventListener("click", () => next(content, send, t, locale, preferredLocale));
}

function answerPair(selected, content, send, t, locale, preferredLocale) {
  if (listeningState.answered) return;
  const deck = rankedPairs(); const item = deck[listeningState.index]; const correct = selected === item.answer;
  listeningState.selected = selected; listeningState.answered = true; listeningState.total += 1; if (correct) listeningState.correct += 1;
  void send?.("practice.event.record", { event: practiceEvent({ domain: "LISTENING", activity: "MINIMAL_PAIR", targetKey: `pair:${item.id}`, correct, metadata: { drill_id: item.id } }) }).catch(() => {});
  rerender(content, send, t, locale, preferredLocale);
}

function checkDictation(content, send, t, locale, preferredLocale) {
  const deck = rankedDictation(); const item = deck[listeningState.index]; const answer = content.querySelector("#dictation-answer")?.value || ""; const comparison = compareDictation(answer, item.sentence);
  listeningState.dictationAnswer = answer; listeningState.dictationChecked = true; listeningState.total += 1; if (comparison.correct) listeningState.correct += 1;
  void send?.("practice.event.record", { event: practiceEvent({ domain: "LISTENING", activity: "DICTATION", targetKey: `dictation:${item.skill}`, correct: comparison.correct, metadata: { drill_id: item.id } }) }).catch(() => {});
  rerender(content, send, t, locale, preferredLocale);
}

function selfCheckShadow(value, content, send, t, locale, preferredLocale) {
  if (listeningState.shadowSelf) return;
  const item = SHADOWING_DRILLS[listeningState.index % SHADOWING_DRILLS.length]; listeningState.shadowSelf = value;
  void send?.("practice.event.record", { event: practiceEvent({ domain: "LISTENING", activity: "SHADOWING_SELF_CHECK", targetKey: `shadow:${item.id}`, correct: value === "clear", metadata: { drill_id: item.id } }) }).catch(() => {});
  rerender(content, send, t, locale, preferredLocale);
}

function next(content, send, t, locale, preferredLocale) {
  const size = listeningState.mode === "pairs" ? rankedPairs().length : listeningState.mode === "dictation" ? rankedDictation().length : SHADOWING_DRILLS.length;
  listeningState = { ...listeningState, index: (listeningState.index + 1) % size, selected: "", answered: false, dictationAnswer: "", dictationChecked: false, shadowStep: 0, shadowSelf: "" };
  rerender(content, send, t, locale, preferredLocale);
}

function rerender(content, send, t, locale, preferredLocale) { const stage = content.querySelector("#listening-stage"); if (!stage) return; stage.innerHTML = listeningStage(t, locale); bindListeningStage(content, send, t, locale, preferredLocale); }
function play(value, rate, preferredLocale, t) { const ok = speakTextAtRate(value, "en", preferredLocale, rate); const status = document.getElementById("listening-audio-status"); if (status) status.textContent = ok ? t("listening.playing") : t("ipa.audioUnavailable"); }
function rankedPairs() { return rankByMistakes(MINIMAL_PAIR_DRILLS, listeningMistakes, (item) => `pair:${item.id}`); }
function rankedDictation() { return rankByMistakes(DICTATION_DRILLS, listeningMistakes, (item) => `dictation:${item.skill}`); }
function localize(value, locale) { return typeof value === "string" ? value : locale === "vi" ? (value?.vi || value?.en || "") : (value?.en || value?.vi || ""); }

export function normalizeDictation(value) { return String(value || "").toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9'\s-]/g, " ").replace(/\s+/g, " ").trim(); }
export function compareDictation(answer, expected) {
  const actual = normalizeDictation(answer);
  const target = normalizeDictation(expected);
  const expectedTokens = target.split(" ").filter(Boolean);
  const actualTokens = actual.split(" ").filter(Boolean);
  const rows = Array.from({ length: expectedTokens.length + 1 }, () => Array(actualTokens.length + 1).fill(0));
  for (let i = expectedTokens.length - 1; i >= 0; i -= 1) {
    for (let j = actualTokens.length - 1; j >= 0; j -= 1) {
      rows[i][j] = expectedTokens[i] === actualTokens[j] ? 1 + rows[i + 1][j + 1] : Math.max(rows[i + 1][j], rows[i][j + 1]);
    }
  }
  const matchedExpected = new Set();
  let i = 0; let j = 0;
  while (i < expectedTokens.length && j < actualTokens.length) {
    if (expectedTokens[i] === actualTokens[j]) { matchedExpected.add(i); i += 1; j += 1; }
    else if (rows[i + 1][j] >= rows[i][j + 1]) i += 1;
    else j += 1;
  }
  return { correct: actual === target, tokens: expectedTokens.map((token, index) => ({ expected: token, match: matchedExpected.has(index) })) };
}
export function listeningTargetLabel(key) {
  const value = String(key || "");
  if (value.startsWith("pair:")) { const item = MINIMAL_PAIR_DRILLS.find((entry) => `pair:${entry.id}` === value); return item ? `${item.left.ipa} ↔ ${item.right.ipa} · ${item.left.word}/${item.right.word}` : value; }
  if (value.startsWith("dictation:")) return `Dictation · ${value.slice("dictation:".length).replaceAll("-", " ")}`;
  if (value.startsWith("shadow:")) { const item = SHADOWING_DRILLS.find((entry) => `shadow:${entry.id}` === value); return item ? `Shadowing · ${item.chunks[0]}` : value; }
  return value;
}
function escapeText(value) { return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char])); }
