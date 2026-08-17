import { getI18n } from "./i18n.js";
import { mistakePriority, practiceEvent } from "./learning-signals.js";
import { speakTextAtRate } from "./pronunciation.js";

const text = (en, vi) => Object.freeze({ en, vi });
const prompt = (id, grammarTarget, grammarCue, question, cues, model) => Object.freeze({ id, grammarTarget, grammarCue, question, cues: Object.freeze(cues), model });

export const SPEAKING_PROMPTS = Object.freeze([
  prompt("recent-learning", "present-perfect", "have/has + V3", text("Talk about something useful you have learned recently.", "Hãy nói về một điều hữu ích bạn đã học gần đây."), [text("What did you learn?", "Bạn đã học điều gì?"), text("How has it helped you?", "Nó đã giúp bạn như thế nào?")], "I've recently learned how to plan my work in smaller steps, and it has helped me stay focused."),
  prompt("imagined-place", "second-conditional", "If + past, would + V1", text("If you could live anywhere for one year, where would you live and why?", "Nếu có thể sống ở bất kỳ đâu trong một năm, bạn sẽ sống ở đâu và vì sao?"), [text("Describe the place.", "Mô tả nơi đó."), text("Explain what you would do there.", "Giải thích bạn sẽ làm gì ở đó.")], "If I could live anywhere for a year, I'd choose a small city near the sea because I'd like a slower daily rhythm."),
  prompt("past-change", "past-simple", "past simple + sequencing", text("Tell a short story about a time your plans changed unexpectedly.", "Kể một câu chuyện ngắn về lần kế hoạch của bạn thay đổi bất ngờ."), [text("What was the original plan?", "Kế hoạch ban đầu là gì?"), text("What happened next?", "Sau đó chuyện gì xảy ra?")], "Last month I planned to travel on Saturday, but my train was cancelled, so I stayed home and changed the trip to Sunday."),
  prompt("give-advice", "should-ought-to", "should / could + V1", text("Give three pieces of advice to someone who wants to improve their English.", "Đưa ra ba lời khuyên cho một người muốn cải thiện tiếng Anh."), [text("Include one daily habit.", "Nêu một thói quen hằng ngày."), text("Explain why one tip matters.", "Giải thích vì sao một lời khuyên quan trọng.")], "You should read a little every day, and you could keep a short mistake list so the same problem becomes easier to notice."),
  prompt("future-plan", "be-going-to", "be going to + V1", text("Describe one plan you are going to complete this week.", "Mô tả một kế hoạch bạn sẽ hoàn thành trong tuần này."), [text("Say what you are going to do.", "Nói bạn sẽ làm gì."), text("Mention one possible obstacle.", "Nêu một trở ngại có thể xảy ra.")], "I'm going to finish a small project this week, and I'm going to block two evenings so I have enough time for it."),
  prompt("wish-skill", "wish-if-only", "wish + past simple", text("Talk about one skill you wish you were better at.", "Nói về một kỹ năng bạn ước mình giỏi hơn."), [text("Why does the skill matter to you?", "Vì sao kỹ năng đó quan trọng với bạn?"), text("What are you doing about it now?", "Hiện giờ bạn đang làm gì để cải thiện?")], "I wish I were better at speaking in meetings because I often know the idea but need more time to express it clearly."),
  prompt("compare-learning", "comparatives", "comparative forms + whereas/but", text("Compare two ways of learning English and say which works better for you.", "So sánh hai cách học tiếng Anh và nói cách nào hiệu quả hơn với bạn."), [text("Give one advantage of each.", "Nêu một ưu điểm của mỗi cách."), text("Choose one for your own routine.", "Chọn một cách cho thói quen của bạn.")], "Reading articles is more realistic than studying isolated sentences, but short drills are easier to repeat when I need focused practice."),
  prompt("first-conditional-plan", "first-conditional", "If + present, will + V1", text("Explain what you will do if you have an extra free hour tomorrow.", "Giải thích bạn sẽ làm gì nếu ngày mai có thêm một giờ rảnh."), [text("Use one real condition.", "Dùng một điều kiện có khả năng xảy ra."), text("Add a reason for your choice.", "Thêm lý do cho lựa chọn của bạn.")], "If I have an extra hour tomorrow, I'll go for a walk because I usually think more clearly after some time outside.")
]);

let speakingState = { index: 0, step: "plan", secondsLeft: 45, checks: null, result: null };
let timerID = null;
let speakingMistakes = [];
let grammarMistakes = [];
let recentWords = [];
let activeSend = null;
let activeLocale = "en";
let activeVoice = "en-US";

export async function renderSpeakingPractice({ content, send, preferredLocale = "en-US" }) {
  stopSpeakingTimer();
  activeSend = send;
  activeVoice = preferredLocale;
  activeLocale = getI18n().locale;
  const [speakingResponse, grammarResponse, home] = await Promise.all([
    send?.("practice.mistakes", { query: { domain: "SPEAKING", limit: 50 } }).catch(() => ({ items: [] })),
    send?.("practice.mistakes", { query: { domain: "GRAMMAR", limit: 50 } }).catch(() => ({ items: [] })),
    send?.("home.get").catch(() => ({}))
  ]);
  speakingMistakes = speakingResponse?.items || [];
  grammarMistakes = grammarResponse?.items || [];
  recentWords = recentSpeakingWords(home);
  content.innerHTML = speakingHTML();
  bindSpeaking(content);
}

function speakingHTML() {
  const t = (key, params = {}) => getI18n().t(key, params);
  const deck = rankSpeakingPrompts(speakingMistakes, grammarMistakes);
  if (speakingState.index >= deck.length) speakingState.index = 0;
  const item = deck[speakingState.index];
  return `<section class="speaking-practice" aria-labelledby="speaking-title">
    <header class="ipa-section-head"><div><span class="eyebrow">${t("speaking.eyebrow")}</span><h2 id="speaking-title">${t("speaking.title")}</h2><p>${t("speaking.description")}</p></div><span class="speaking-privacy"><svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#info"></use></svg>${t("speaking.privacy")}</span></header>
    <div class="speaking-progress" aria-label="${escapeText(t("speaking.progressA11y"))}">${["plan","speak","check"].map((step, index) => `<span class="${speakingStepIndex() >= index ? "active" : ""}"><i>${index + 1}</i>${t(`speaking.step.${step}`)}</span>`).join("")}</div>
    <article class="speaking-card">${speakingStage(item, t)}</article>
    <p id="speaking-audio-status" class="sr-only" role="status" aria-live="polite"></p>
  </section>`;
}

function speakingStage(item, t) {
  if (speakingState.step === "speak") return speakingLiveHTML(item, t);
  if (speakingState.step === "check") return speakingCheckHTML(item, t);
  if (speakingState.step === "done") return speakingDoneHTML(item, t);
  return speakingPlanHTML(item, t);
}

function speakingPlanHTML(item, t) {
  const vocabulary = recentWords.length ? `<div class="speaking-vocab"><span>${t("speaking.optionalWords")}</span>${recentWords.map((word) => `<strong>${escapeText(word)}</strong>`).join("")}</div>` : "";
  return `<div class="speaking-plan">
    <div class="speaking-prompt"><span class="eyebrow">${t("speaking.prompt")}</span><h3>${escapeText(localize(item.question))}</h3><div class="speaking-grammar-cue"><span>${t("speaking.targetGrammar")}</span><strong>${escapeText(item.grammarCue)}</strong></div></div>
    <div class="speaking-cues"><span>${t("speaking.ideaCues")}</span><ul>${item.cues.map((cue) => `<li>${escapeText(localize(cue))}</li>`).join("")}</ul></div>
    ${vocabulary}
    <details class="speaking-model"><summary>${t("speaking.needModel")}</summary><div><p>${escapeText(item.model)}</p><button type="button" class="secondary" data-speaking-model="${escapeText(item.model)}"><svg class="ui-icon" aria-hidden="true"><use href="icons.svg#volume"></use></svg>${t("speaking.hearModel")}</button></div></details>
    <button type="button" class="primary speaking-start" id="speaking-start">${t("speaking.start")}</button>
  </div>`;
}

function speakingLiveHTML(item, t) {
  return `<div class="speaking-live">
    <div class="speaking-live-head"><div><span class="eyebrow">${t("speaking.speakNow")}</span><h3>${escapeText(localize(item.question))}</h3></div><strong id="speaking-timer" aria-label="${escapeText(t("speaking.timeRemaining"))}">${formatTimer(speakingState.secondsLeft)}</strong></div>
    <p>${t("speaking.liveCopy")}</p>
    <div class="speaking-cue-strip">${item.cues.map((cue) => `<span>${escapeText(localize(cue))}</span>`).join("")}</div>
    <button type="button" class="primary" id="speaking-finished">${t("speaking.finished")}</button>
  </div>`;
}

function speakingCheckHTML(item, t) {
  return `<form id="speaking-check-form" class="speaking-check-form">
    <div><span class="eyebrow">${t("speaking.selfCheck")}</span><h3>${t("speaking.selfCheckTitle")}</h3><p>${t("speaking.selfCheckCopy")}</p></div>
    ${rubricField("target", t("speaking.checkTarget"), t)}
    ${rubricField("example", t("speaking.checkExample"), t)}
    ${rubricField("flow", t("speaking.checkFlow"), t)}
    <div id="speaking-check-error" class="speaking-check-error" role="alert" hidden>${t("speaking.answerAll")}</div>
    <button type="submit" class="primary">${t("speaking.finishCheck")}</button>
  </form>`;
}

function rubricField(name, legend, t) {
  return `<fieldset class="speaking-rubric"><legend>${legend}</legend><label><input type="radio" name="${name}" value="yes"> <span>${t("speaking.yes")}</span></label><label><input type="radio" name="${name}" value="notyet"> <span>${t("speaking.notYet")}</span></label></fieldset>`;
}

function speakingDoneHTML(item, t) {
  const result = speakingState.result || { allClear: false, gaps: [] };
  return `<div class="speaking-done"><span class="eyebrow">${t("speaking.completed")}</span><h3>${result.allClear ? t("speaking.clearTitle") : t("speaking.retryTitle")}</h3><p>${result.allClear ? t("speaking.clearCopy") : t("speaking.retryCopy")}</p>${result.gaps.length ? `<ul>${result.gaps.map((gap) => `<li>${escapeText(t(`speaking.gap.${gap}`))}</li>`).join("")}</ul>` : ""}<div class="speaking-done-actions"><button type="button" class="secondary" id="speaking-repeat">${t("speaking.repeatPrompt")}</button><button type="button" class="primary" id="speaking-next">${t("speaking.nextPrompt")}</button></div><small>${t("speaking.storageNote")}</small></div>`;
}

function bindSpeaking(content) {
  content.querySelector("#speaking-start")?.addEventListener("click", () => { speakingState.step = "speak"; speakingState.secondsLeft = 45; rerenderSpeaking(content); startSpeakingTimer(); });
  content.querySelector("#speaking-finished")?.addEventListener("click", () => { stopSpeakingTimer(); speakingState.step = "check"; rerenderSpeaking(content); });
  content.querySelector("#speaking-check-form")?.addEventListener("submit", (event) => submitSpeakingCheck(event, content));
  content.querySelector("#speaking-repeat")?.addEventListener("click", () => { speakingState = { ...speakingState, step: "plan", secondsLeft: 45, checks: null, result: null }; rerenderSpeaking(content); });
  content.querySelector("#speaking-next")?.addEventListener("click", () => { speakingState = { index: (speakingState.index + 1) % SPEAKING_PROMPTS.length, step: "plan", secondsLeft: 45, checks: null, result: null }; rerenderSpeaking(content); });
  for (const button of content.querySelectorAll("[data-speaking-model]")) button.addEventListener("click", () => {
    const ok = speakTextAtRate(button.dataset.speakingModel || "", "en", activeVoice, .92);
    const status = document.getElementById("speaking-audio-status");
    if (status) status.textContent = ok ? getI18n().t("speaking.modelPlaying") : getI18n().t("ipa.audioUnavailable");
  });
}

function submitSpeakingCheck(event, content) {
  event.preventDefault();
  const form = event.currentTarget;
  const checks = {};
  for (const name of ["target", "example", "flow"]) checks[name] = form.elements[name]?.value || "";
  if (Object.values(checks).some((value) => !value)) {
    const error = content.querySelector("#speaking-check-error");
    if (error) error.hidden = false;
    return;
  }
  const deck = rankSpeakingPrompts(speakingMistakes, grammarMistakes);
  const item = deck[speakingState.index];
  const gaps = Object.entries(checks).filter(([, value]) => value !== "yes").map(([key]) => key);
  const allClear = gaps.length === 0;
  speakingState.checks = checks;
  speakingState.result = { allClear, gaps };
  speakingState.step = "done";
  void activeSend?.("practice.event.record", { event: practiceEvent({
    domain: "SPEAKING", activity: "GUIDED_SPEAKING_SELF_CHECK", targetKey: `speak:${item.id}`, contrastKey: item.grammarTarget,
    correct: allClear,
    metadata: { prompt_id: item.id, used_target: checks.target === "yes", used_example: checks.example === "yes", kept_flow: checks.flow === "yes" }
  }) }).catch(() => {});
  rerenderSpeaking(content);
}

function rerenderSpeaking(content) {
  stopSpeakingTimer();
  const card = content.querySelector(".speaking-card");
  const progress = content.querySelector(".speaking-progress");
  if (!card || !progress) return;
  const t = (key, params = {}) => getI18n().t(key, params);
  const deck = rankSpeakingPrompts(speakingMistakes, grammarMistakes);
  if (speakingState.index >= deck.length) speakingState.index = 0;
  card.innerHTML = speakingStage(deck[speakingState.index], t);
  progress.innerHTML = ["plan","speak","check"].map((step, index) => `<span class="${speakingStepIndex() >= index ? "active" : ""}"><i>${index + 1}</i>${t(`speaking.step.${step}`)}</span>`).join("");
  bindSpeaking(content);
}

function startSpeakingTimer() {
  stopSpeakingTimer();
  timerID = setInterval(() => {
    const target = document.getElementById("speaking-timer");
    if (!target) { stopSpeakingTimer(); return; }
    if (speakingState.secondsLeft > 0) speakingState.secondsLeft -= 1;
    target.textContent = formatTimer(speakingState.secondsLeft);
    if (speakingState.secondsLeft === 0) { stopSpeakingTimer(); target.classList.add("elapsed"); }
  }, 1000);
}

function stopSpeakingTimer() { if (timerID != null) clearInterval(timerID); timerID = null; }
function speakingStepIndex() { return speakingState.step === "plan" ? 0 : speakingState.step === "speak" ? 1 : 2; }
function formatTimer(seconds) { const value = Math.max(0, Number(seconds) || 0); return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`; }
function localize(value) { return typeof value === "string" ? value : activeLocale === "vi" ? (value?.vi || value?.en || "") : (value?.en || value?.vi || ""); }

export function recentSpeakingWords(home = {}, limit = 2) {
  const out = [];
  const seen = new Set();
  for (const item of Array.isArray(home?.recent) ? home.recent : []) {
    const value = String(item?.display_text || item?.text || "").trim();
    const key = value.toLocaleLowerCase();
    if (!value || seen.has(key)) continue;
    seen.add(key); out.push(value);
    if (out.length >= limit) break;
  }
  return out;
}

export function rankSpeakingPrompts(speaking = [], grammar = []) {
  const direct = new Map((speaking || []).map((item) => [String(item.target_key || ""), mistakePriority(item)]));
  const grammarScores = new Map();
  for (const item of grammar || []) grammarScores.set(String(item.target_key || ""), Math.max(grammarScores.get(String(item.target_key || "")) || 0, mistakePriority(item)));
  return [...SPEAKING_PROMPTS].sort((left, right) => speakingPromptScore(right, direct, grammarScores) - speakingPromptScore(left, direct, grammarScores));
}
function speakingPromptScore(item, direct, grammarScores) { return (direct.get(`speak:${item.id}`) || 0) * 1000 + (grammarScores.get(item.grammarTarget) || 0); }

export function speakingTargetLabel(key) {
  const item = SPEAKING_PROMPTS.find((entry) => `speak:${entry.id}` === String(key || ""));
  return item ? `Speaking · ${item.question.en}` : String(key || "");
}

function escapeText(value) { return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char])); }
