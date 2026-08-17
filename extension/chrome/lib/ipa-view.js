import { getI18n } from "./i18n.js";
import {
  IPA_FILTERS,
  IPA_GROUPS,
  IPA_LISTEN_PRACTICE,
  IPA_READ_PRACTICE,
  filterIPASounds,
  ipaGroup,
  ipaSound,
  localizeIPAValue
} from "./ipa-map.js";
import { speakText } from "./pronunciation.js";
import { practiceEvent, rankByMistakes } from "./learning-signals.js";
import { renderListeningLab } from "./listening-lab.js";
import { renderSpeakingPractice } from "./speaking-practice.js";

let ipaState = {
  section: "explore",
  filter: "all",
  soundId: "",
  practiceMode: "listen",
  challengeIndex: 0,
  answered: false,
  selected: "",
  correctCount: 0,
  answeredCount: 0
};
let preferredLocale = "en-US";
let ipaSend = null;
let ipaMistakes = [];

export async function renderIPAView({ view, send, initialSection = "" }) {
  ipaSend = send;
  if (["explore", "practice", "listening", "speaking"].includes(initialSection)) ipaState.section = initialSection;
  const [learning, mistakes] = await Promise.all([
    send("learning.preferences.get").catch(() => ({})),
    send("practice.mistakes", { query: { domain: "PRONUNCIATION", limit: 50 } }).catch(() => ({ items: [] }))
  ]);
  ipaMistakes = Array.isArray(mistakes?.items) ? mistakes.items : [];
  preferredLocale = learning?.preferred_pronunciation_locale || "en-US";
  const t = (key, params = {}) => getI18n().t(key, params);
  view.innerHTML = `
    <main class="ipa-page">
      <header class="page-head ipa-page-head">
        <div>
          <span class="eyebrow">${t("ipa.eyebrow")}</span>
          <h1>${t("ipa.title")}</h1>
          <p class="muted">${t("ipa.description")}</p>
        </div>
      </header>
      <div class="ipa-mode-tabs" role="tablist" aria-label="${escapeText(t("ipa.modeA11y"))}">
        <button type="button" role="tab" data-ipa-section="explore" class="ipa-mode-tab ${ipaState.section === "explore" ? "active" : ""}" aria-selected="${ipaState.section === "explore"}">${t("ipa.explore")}</button>
        <button type="button" role="tab" data-ipa-section="practice" class="ipa-mode-tab ${ipaState.section === "practice" ? "active" : ""}" aria-selected="${ipaState.section === "practice"}">${t("ipa.practice")}</button>
        <button type="button" role="tab" data-ipa-section="listening" class="ipa-mode-tab ${ipaState.section === "listening" ? "active" : ""}" aria-selected="${ipaState.section === "listening"}">${t("ipa.listeningLab")}</button>
        <button type="button" role="tab" data-ipa-section="speaking" class="ipa-mode-tab ${ipaState.section === "speaking" ? "active" : ""}" aria-selected="${ipaState.section === "speaking"}">${t("ipa.speaking")}</button>
      </div>
      <div id="ipa-content"></div>
      <p id="ipa-audio-status" class="sr-only" role="status" aria-live="polite"></p>
    </main>`;
  bindSectionTabs(t);
  await renderIPAContent(t);
}

async function renderIPAContent(t) {
  const content = document.getElementById("ipa-content");
  if (!content) return;
  if (ipaState.section === "practice") return renderPractice(content, t);
  if (ipaState.section === "listening") return await renderListeningLab({ content, send: ipaSend, preferredLocale });
  if (ipaState.section === "speaking") return await renderSpeakingPractice({ content, send: ipaSend, preferredLocale });
  return renderExplorer(content, t);
}

function renderExplorer(content, t) {
  const locale = getI18n().locale;
  const selected = ipaState.soundId ? ipaSound(ipaState.soundId) : null;
  const filtered = filterIPASounds(ipaState.filter);
  const visibleIds = new Set(filtered.map((item) => item.id));
  content.innerHTML = `
    <section class="ipa-explorer" aria-labelledby="ipa-map-title">
      <header class="ipa-section-head">
        <div><span class="eyebrow">${t("ipa.mapEyebrow")}</span><h2 id="ipa-map-title">${t("ipa.mapTitle")}</h2><p>${t("ipa.mapCopy")}</p></div>
        <div class="ipa-accent-note"><svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#volume"></use></svg><span>${escapeText(t("ipa.voiceNote", { locale: preferredLocale }))}</span></div>
      </header>
      <div class="ipa-filter-row" role="group" aria-label="${escapeText(t("ipa.filterA11y"))}">
        ${IPA_FILTERS.map((filter) => `<button type="button" class="filter-chip ${ipaState.filter === filter ? "active" : ""}" data-ipa-filter="${filter}" aria-pressed="${ipaState.filter === filter}">${t(`ipa.filter.${filter}`)}</button>`).join("")}
      </div>
      ${selected ? soundFocusHTML(selected, locale, t) : ""}
      <div class="ipa-groups">
        ${IPA_GROUPS.map((group) => {
          const sounds = filtered.filter((item) => item.groupId === group.id && visibleIds.has(item.id));
          if (!sounds.length) return "";
          return `<section class="ipa-group" aria-labelledby="ipa-group-${escapeText(group.id)}"><header><div><h3 id="ipa-group-${escapeText(group.id)}">${escapeText(localizeIPAValue(group.title, locale))}</h3><p>${escapeText(localizeIPAValue(group.copy, locale))}</p></div><span>${t("ipa.soundCount", { count: sounds.length })}</span></header><div class="ipa-sound-grid">${sounds.map((item) => soundCardHTML(item, t)).join("")}</div></section>`;
        }).join("")}
      </div>
      <p class="ipa-chart-note"><svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#info"></use></svg><span>${t("ipa.chartNote")}</span></p>
    </section>`;
  bindExplorer(t);
}

function soundCardHTML(item, t) {
  const example = item.examples[0];
  const voice = item.voiced == null ? "" : `<span class="ipa-sound-voice">${t(item.voiced ? "ipa.voiced" : "ipa.unvoiced")}</span>`;
  return `<button type="button" class="ipa-sound-card ${ipaState.soundId === item.id ? "selected" : ""}" data-ipa-sound="${escapeText(item.id)}" aria-label="${escapeText(t("ipa.openSound", { symbol: item.symbol, word: example.word }))}"><strong>${escapeText(item.symbol)}</strong><span class="ipa-sound-example">${escapeText(example.word)}</span>${voice}</button>`;
}

function soundFocusHTML(item, locale, t) {
  const group = ipaGroup(item.groupId);
  const voice = item.voiced == null ? t("ipa.vowelVoice") : t(item.voiced ? "ipa.voiced" : "ipa.unvoiced");
  const pair = item.contrast ? `
    <section class="ipa-focus-panel ipa-pair-panel">
      <span class="eyebrow">${t("ipa.minimalPair")}</span>
      <h4>${t("ipa.compareByEar")}</h4>
      <div class="ipa-pair-grid">
        ${pairButtonHTML(item.symbol, item.examples[0].word, item.examples[0].ipa, t)}
        ${pairButtonHTML(item.contrast.symbol, item.contrast.word, item.contrast.ipa, t)}
      </div>
      <p>${escapeText(localizeIPAValue(item.contrast.note, locale))}</p>
    </section>` : "";
  return `
    <article id="ipa-sound-focus" class="ipa-sound-focus" aria-labelledby="ipa-focus-title">
      <div class="ipa-focus-symbol"><span>${escapeText(group ? localizeIPAValue(group.title, locale) : "IPA")}</span><strong id="ipa-focus-title">${escapeText(item.symbol)}</strong><small>${escapeText(voice)}</small></div>
      <div class="ipa-focus-content">
        <section class="ipa-focus-panel"><span class="eyebrow">${t("ipa.articulation")}</span><h4>${t("ipa.makeTheSound")}</h4><p>${escapeText(localizeIPAValue(item.cue, locale))}</p></section>
        <section class="ipa-focus-panel"><span class="eyebrow">${t("ipa.examples")}</span><h4>${t("ipa.listenInWords")}</h4><div class="ipa-example-list">${item.examples.map((entry) => `<button type="button" class="ipa-example-button" data-ipa-speak="${escapeText(entry.word)}"><svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#volume"></use></svg><span><strong>${escapeText(entry.word)}</strong><small>${escapeText(entry.ipa)}</small></span></button>`).join("")}</div></section>
        ${pair}
      </div>
    </article>`;
}

function pairButtonHTML(symbol, word, ipa, t) {
  return `<button type="button" class="ipa-pair-word" data-ipa-speak="${escapeText(word)}"><span>${escapeText(symbol)}</span><strong>${escapeText(word)}</strong><small>${escapeText(ipa)}</small><svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#volume"></use></svg><span class="sr-only">${escapeText(t("ipa.listenToWord", { word }))}</span></button>`;
}

function bindExplorer(t) {
  for (const button of document.querySelectorAll("[data-ipa-filter]")) {
    button.addEventListener("click", () => {
      ipaState.filter = button.dataset.ipaFilter || "all";
      ipaState.soundId = "";
      renderIPAContent(t);
    });
  }
  for (const button of document.querySelectorAll("[data-ipa-sound]")) {
    button.addEventListener("click", () => {
      ipaState.soundId = button.dataset.ipaSound || "";
      renderIPAContent(t);
      document.getElementById("ipa-sound-focus")?.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    });
  }
  bindAudioButtons(t);
}

function renderPractice(content, t) {
  const listenMode = ipaState.practiceMode === "listen";
  const deck = listenMode ? adaptiveListenDeck() : IPA_READ_PRACTICE;
  if (ipaState.challengeIndex >= deck.length) ipaState.challengeIndex = 0;
  const challenge = deck[ipaState.challengeIndex];
  content.innerHTML = `
    <section class="ipa-practice" aria-labelledby="ipa-practice-title">
      <header class="ipa-section-head">
        <div><span class="eyebrow">${t("ipa.practiceEyebrow")}</span><h2 id="ipa-practice-title">${t("ipa.practiceTitle")}</h2><p>${t("ipa.practiceCopy")}</p></div>
        <span class="ipa-session-score">${t("ipa.sessionScore", { correct: ipaState.correctCount, answered: ipaState.answeredCount })}</span>
      </header>
      <div class="ipa-practice-modes" role="tablist" aria-label="${escapeText(t("ipa.practiceModeA11y"))}">
        <button type="button" role="tab" class="ipa-practice-mode ${listenMode ? "active" : ""}" data-ipa-practice-mode="listen" aria-selected="${listenMode}">${t("ipa.listenChoose")}</button>
        <button type="button" role="tab" class="ipa-practice-mode ${!listenMode ? "active" : ""}" data-ipa-practice-mode="read" aria-selected="${!listenMode}">${t("ipa.readIPA")}</button>
      </div>
      <article class="ipa-challenge">
        <div class="ipa-challenge-meta"><span>${t("ipa.questionOf", { current: ipaState.challengeIndex + 1, total: deck.length })}</span><small>${listenMode ? t("ipa.listenHint") : t("ipa.readHint")}</small></div>
        ${listenMode ? listenChallengeHTML(challenge, t) : readChallengeHTML(challenge, t)}
      </article>
    </section>`;
  bindPractice(t);
}

function listenChallengeHTML(challenge, t) {
  const answer = ipaSound(challenge.answerId);
  return `
    <div class="ipa-challenge-prompt">
      <span class="eyebrow">${t("ipa.listenChoose")}</span>
      <h3>${t("ipa.whichSound")}</h3>
      <button type="button" class="ipa-play-button" data-ipa-practice-play="${escapeText(challenge.word)}"><svg class="ui-icon" aria-hidden="true"><use href="icons.svg#volume"></use></svg><span>${ipaState.answered ? t("ipa.listenAgain") : t("ipa.playWord")}</span></button>
    </div>
    <div class="ipa-choice-grid">${challenge.choices.map((id) => {
      const item = ipaSound(id);
      const state = practiceChoiceState(id, challenge.answerId);
      return `<button type="button" class="ipa-choice ${state}" data-ipa-answer="${escapeText(id)}" ${ipaState.answered ? "disabled" : ""}><strong>${escapeText(item?.symbol || id)}</strong></button>`;
    }).join("")}</div>
    ${ipaState.answered ? practiceResultHTML(ipaState.selected === challenge.answerId, `${challenge.word} ${challenge.ipa}`, answer ? localizeIPAValue(answer.cue, getI18n().locale) : "", t, challenge.word) : ""}`;
}

function readChallengeHTML(challenge, t) {
  return `
    <div class="ipa-challenge-prompt ipa-read-prompt"><span class="eyebrow">${t("ipa.readIPA")}</span><h3>${t("ipa.whichWord")}</h3><code>${escapeText(challenge.prompt)}</code></div>
    <div class="ipa-choice-grid ipa-word-choice-grid">${challenge.choices.map((word) => {
      const state = practiceChoiceState(word, challenge.answer);
      return `<button type="button" class="ipa-choice ${state}" data-ipa-answer="${escapeText(word)}" ${ipaState.answered ? "disabled" : ""}><strong>${escapeText(word)}</strong></button>`;
    }).join("")}</div>
    ${ipaState.answered ? practiceResultHTML(ipaState.selected === challenge.answer, `${challenge.answer} ${challenge.prompt}`, t("ipa.readResultCopy"), t, challenge.answer) : ""}`;
}

function practiceChoiceState(value, answer) {
  if (!ipaState.answered) return "";
  if (value === answer) return "correct";
  if (value === ipaState.selected) return "incorrect";
  return "dimmed";
}

function practiceResultHTML(correct, answer, explanation, t, word) {
  return `<div class="ipa-practice-result ${correct ? "correct" : "incorrect"}" role="status"><div><span>${correct ? t("ipa.correct") : t("ipa.notQuite")}</span><strong>${escapeText(answer)}</strong><p>${escapeText(explanation)}</p></div><div class="ipa-result-actions"><button type="button" class="secondary" data-ipa-speak="${escapeText(word)}"><svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#volume"></use></svg>${t("ipa.listen")}</button><button type="button" class="primary" id="ipa-next-question">${t("ipa.nextQuestion")}<span aria-hidden="true">→</span></button></div></div>`;
}

function bindPractice(t) {
  for (const button of document.querySelectorAll("[data-ipa-practice-mode]")) {
    button.addEventListener("click", () => {
      const nextMode = button.dataset.ipaPracticeMode || "listen";
      if (nextMode === ipaState.practiceMode) return;
      ipaState.practiceMode = nextMode;
      ipaState.challengeIndex = 0;
      ipaState.answered = false;
      ipaState.selected = "";
      ipaState.correctCount = 0;
      ipaState.answeredCount = 0;
      renderIPAContent(t);
    });
  }
  for (const button of document.querySelectorAll("[data-ipa-answer]")) {
    button.addEventListener("click", () => {
      if (ipaState.answered) return;
      const selected = button.dataset.ipaAnswer || "";
      const challenge = ipaState.practiceMode === "listen" ? adaptiveListenDeck()[ipaState.challengeIndex] : IPA_READ_PRACTICE[ipaState.challengeIndex];
      const answer = ipaState.practiceMode === "listen" ? challenge.answerId : challenge.answer;
      ipaState.selected = selected;
      ipaState.answered = true;
      ipaState.answeredCount += 1;
      const correct = selected === answer;
      if (correct) ipaState.correctCount += 1;
      if (ipaState.practiceMode === "listen") {
        void ipaSend?.("practice.event.record", { event: practiceEvent({
          domain: "PRONUNCIATION",
          activity: "LISTEN_CHOOSE",
          targetKey: challenge.answerId,
          contrastKey: challenge.contrastId || "",
          correct,
          metadata: { word: challenge.word }
        }) }).catch(() => {});
      }
      renderIPAContent(t);
    });
  }
  document.getElementById("ipa-next-question")?.addEventListener("click", () => {
    const deck = ipaState.practiceMode === "listen" ? adaptiveListenDeck() : IPA_READ_PRACTICE;
    ipaState.challengeIndex = (ipaState.challengeIndex + 1) % deck.length;
    ipaState.answered = false;
    ipaState.selected = "";
    renderIPAContent(t);
  });
  bindAudioButtons(t);
}

function bindSectionTabs(t) {
  for (const button of document.querySelectorAll("[data-ipa-section]")) {
    button.addEventListener("click", () => {
      ipaState.section = button.dataset.ipaSection || "explore";
      for (const tab of document.querySelectorAll("[data-ipa-section]")) {
        const active = tab.dataset.ipaSection === ipaState.section;
        tab.classList.toggle("active", active);
        tab.setAttribute("aria-selected", String(active));
      }
      renderIPAContent(t);
    });
  }
}

function adaptiveListenDeck() {
  return rankByMistakes(IPA_LISTEN_PRACTICE, ipaMistakes, (item) => item.answerId);
}

function bindAudioButtons(t) {
  for (const button of document.querySelectorAll("[data-ipa-speak], [data-ipa-practice-play]")) {
    button.addEventListener("click", () => {
      const word = button.dataset.ipaSpeak || button.dataset.ipaPracticePlay || "";
      const played = speakText(word, "en", preferredLocale);
      const status = document.getElementById("ipa-audio-status");
      if (status) status.textContent = played ? t("ipa.playing", { word }) : t("ipa.audioUnavailable");
    });
  }
}

function prefersReducedMotion() {
  return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
}

function escapeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}
