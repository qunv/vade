import { getI18n } from "./i18n.js";
import { GRAMMAR_GROUPS, GRAMMAR_TOPICS, filterGrammarTopics, grammarGroupTopics } from "./grammar-map.js";
import { grammarGroupGuide, grammarLesson, localizeGrammarValue } from "./grammar-lessons.js";
import { localizeGrammarPractice, rankedGrammarPractice } from "./grammar-practice.js";
import { practiceEvent } from "./learning-signals.js";
import { checkTransformationAnswer, localizeProductionValue, rankedGrammarTransforms } from "./production-practice.js";

let grammarState = { query: "", groupId: "", topicId: "", section: "learn", practiceIndex: 0, practiceAnswered: false, practiceSelected: "", practiceCorrect: 0, practiceTotal: 0, produceIndex: 0, produceAnswer: "", produceChecked: false, produceCorrect: 0, produceTotal: 0 };
let grammarSend = null;
let grammarMistakes = [];
let grammarWritingMistakes = [];

export async function renderGrammarView({ view, send, initialSection = "" }) {
  grammarSend = send;
  if (["learn", "practice", "produce"].includes(initialSection)) grammarState.section = initialSection;
  const [grammarResponse, writingResponse] = await Promise.all([
    send?.("practice.mistakes", { query: { domain: "GRAMMAR", limit: 50 } }).catch(() => ({ items: [] })),
    send?.("practice.mistakes", { query: { domain: "WRITING", limit: 50 } }).catch(() => ({ items: [] }))
  ]);
  grammarMistakes = grammarResponse?.items || [];
  grammarWritingMistakes = writingResponse?.items || [];
  const t = (key, params = {}) => getI18n().t(key, params);
  view.innerHTML = `
    <main class="grammar-page">
      <header class="page-head grammar-page-head">
        <div>
          <span class="eyebrow">${t("grammar.eyebrow")}</span>
          <h1>${t("grammar.title")}</h1>
          <p class="muted">${t("grammar.description")}</p>
        </div>
      </header>
      <div class="grammar-mode-tabs" role="tablist" aria-label="${escapeText(t("grammar.modeA11y"))}">
        <button type="button" role="tab" class="grammar-mode-tab ${grammarState.section === "learn" ? "active" : ""}" data-grammar-section="learn" aria-selected="${grammarState.section === "learn"}">${t("grammar.learn")}</button>
        <button type="button" role="tab" class="grammar-mode-tab ${grammarState.section === "practice" ? "active" : ""}" data-grammar-section="practice" aria-selected="${grammarState.section === "practice"}">${t("grammar.practice")}</button>
        <button type="button" role="tab" class="grammar-mode-tab ${grammarState.section === "produce" ? "active" : ""}" data-grammar-section="produce" aria-selected="${grammarState.section === "produce"}">${t("grammar.produce")}</button>
      </div>
      <label class="grammar-search-field" ${grammarState.section !== "learn" ? "hidden" : ""}>
        <span class="sr-only">${t("grammar.searchA11y")}</span>
        <svg class="ui-icon" aria-hidden="true"><use href="icons.svg#search"></use></svg>
        <input id="grammar-search" type="search" value="${escapeText(grammarState.query)}" placeholder="${escapeText(t("grammar.searchPlaceholder"))}" autocomplete="off" spellcheck="false">
        <button id="grammar-search-clear" type="button" class="grammar-search-clear"${grammarState.query ? "" : " hidden"}>${t("grammar.clear")}</button>
      </label>
      <div id="grammar-content"></div>
    </main>`;

  for (const button of document.querySelectorAll("[data-grammar-section]")) {
    button.addEventListener("click", () => {
      grammarState.section = button.dataset.grammarSection || "learn";
      grammarState.practiceAnswered = false;
      grammarState.practiceSelected = "";
      grammarState.produceChecked = false;
      grammarState.produceAnswer = "";
      renderGrammarView({ view, send });
    });
  }
  const search = document.getElementById("grammar-search");
  search?.addEventListener("input", () => {
    grammarState.query = search.value;
    grammarState.topicId = "";
    syncSearchClear();
    renderGrammarContent(t);
  });
  document.getElementById("grammar-search-clear")?.addEventListener("click", () => {
    grammarState.query = "";
    if (search) search.value = "";
    syncSearchClear();
    renderGrammarContent(t);
    search?.focus();
  });
  renderGrammarContent(t);
}

function renderGrammarContent(t) {
  const content = document.getElementById("grammar-content");
  if (!content) return;
  if (grammarState.section === "practice") return renderGrammarPractice(content, t);
  if (grammarState.section === "produce") return renderGrammarProduction(content, t);
  if (grammarState.query.trim()) return renderSearchResults(content, t);
  if (grammarState.topicId) return renderTopicLesson(content, t);
  if (grammarState.groupId) return renderGroupDetail(content, t);
  renderGroupIndex(content, t);
}

function renderGroupIndex(content, t) {
  content.innerHTML = `
    <section class="grammar-index" aria-labelledby="grammar-index-title">
      <header class="grammar-section-heading">
        <div><span class="eyebrow">${t("grammar.browseEyebrow")}</span><h2 id="grammar-index-title">${t("grammar.browseTitle")}</h2><p class="muted">${t("grammar.browseCopy")}</p></div>
      </header>
      <div class="grammar-group-grid">${GRAMMAR_GROUPS.map((group, index) => groupCard(group, index, t)).join("")}</div>
    </section>`;
  bindGroupCards(t);
}

function groupCard(group, index, t) {
  return `
    <button type="button" class="grammar-group-card" data-grammar-group="${escapeText(group.id)}">
      <span class="grammar-group-number" aria-hidden="true">${String(index + 1).padStart(2, "0")}</span>
      <div class="grammar-group-card-copy">
        <h3>${escapeText(t(group.titleKey))}</h3>
        <p>${escapeText(t(group.descriptionKey))}</p>
        <div class="grammar-subgroup-preview" aria-label="${escapeText(t("grammar.contains"))}">${group.subgroups.map((item) => `<span>${escapeText(t(item.titleKey))}</span>`).join("")}</div>
      </div>
      <div class="grammar-group-card-foot"><strong>${t("grammar.openGroup")} <span aria-hidden="true">→</span></strong></div>
    </button>`;
}

function renderGroupDetail(content, t) {
  const group = GRAMMAR_GROUPS.find((item) => item.id === grammarState.groupId);
  if (!group) {
    grammarState.groupId = "";
    return renderGroupIndex(content, t);
  }
  const guide = grammarGroupGuide(group.id);
  content.innerHTML = `
    <section class="grammar-group-detail" aria-labelledby="grammar-group-title">
      <button id="grammar-groups-back" class="grammar-back" type="button"><svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#arrow-left"></use></svg>${t("grammar.backGroups")}</button>
      <header class="grammar-detail-hero">
        <div><span class="eyebrow">${t("grammar.grammarGroup")}</span><h2 id="grammar-group-title">${escapeText(t(group.titleKey))}</h2><p>${escapeText(t(group.descriptionKey))}</p></div>
      </header>
      ${guide ? groupGuideHTML(guide, t) : ""}
      <div class="grammar-subgroup-list">${group.subgroups.map((subgroup) => subgroupDisclosure(group, subgroup, t)).join("")}</div>
    </section>`;
  document.getElementById("grammar-groups-back")?.addEventListener("click", () => {
    grammarState.groupId = "";
    grammarState.topicId = "";
    renderGrammarContent(t);
  });
  bindTopicCards(t);
}

function groupGuideHTML(guide, t) {
  const locale = getI18n().locale;
  return `<section class="grammar-guide" aria-labelledby="grammar-guide-title">
    <div class="grammar-guide-head"><span class="eyebrow">${t("grammar.mentalModel")}</span><h3 id="grammar-guide-title">${escapeText(localizeGrammarValue(guide.title, locale))}</h3><p>${escapeText(localizeGrammarValue(guide.copy, locale))}</p></div>
    <div class="grammar-guide-grid">${guide.rows.map((row) => `<article><strong>${escapeText(row.label)}</strong><span>${escapeText(localizeGrammarValue(row.cue, locale))}</span><code>${escapeText(row.formula)}</code></article>`).join("")}</div>
  </section>`;
}

function subgroupDisclosure(group, subgroup, t) {
  const topics = grammarGroupTopics(group.id, subgroup.id);
  return `
    <details class="grammar-subgroup"${group.subgroups.length === 1 ? " open" : ""}>
      <summary><div><strong>${escapeText(t(subgroup.titleKey))}</strong><span>${escapeText(t("grammar.topicCount", { count: topics.length }))}</span></div><svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#chevron-down"></use></svg></summary>
      <div class="grammar-topic-list">${topics.map((item) => topicRow(item, t)).join("")}</div>
    </details>`;
}

function topicRow(item, t) {
  const locale = getI18n().locale;
  const lessonData = grammarLesson(item.id);
  const mental = lessonData ? localizeGrammarValue(lessonData.mentalModel, locale) : item.summary;
  const formula = lessonData?.heroFormula || lessonData?.forms?.[0]?.formula || item.pattern || "";
  return `<button type="button" class="grammar-topic" data-grammar-topic="${escapeText(item.id)}">
    <div class="grammar-topic-copy"><strong>${escapeText(item.title)}</strong><p>${escapeText(mental)}</p>${formula ? `<code>${escapeText(formula)}</code>` : ""}</div>
    <span class="grammar-topic-action">${t("grammar.openLesson")}<svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#chevron-right"></use></svg></span>
  </button>`;
}

function renderTopicLesson(content, t) {
  const topic = GRAMMAR_TOPICS.find((item) => item.id === grammarState.topicId);
  if (!topic) {
    grammarState.topicId = "";
    return renderGrammarContent(t);
  }
  const group = groupForTopic(topic.id);
  if (group) grammarState.groupId = group.id;
  const lessonData = grammarLesson(topic.id);
  if (!lessonData) {
    grammarState.topicId = "";
    return renderGroupDetail(content, t);
  }
  const locale = getI18n().locale;
  const mental = localizeGrammarValue(lessonData.mentalModel, locale);

  content.innerHTML = `
    <article class="grammar-lesson" aria-labelledby="grammar-lesson-title">
      <button id="grammar-lesson-back" class="grammar-back" type="button"><svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#arrow-left"></use></svg>${group ? escapeText(t(group.titleKey)) : t("grammar.backGroups")}</button>
      <header class="grammar-lesson-hero">
        <span class="eyebrow">${t("grammar.lessonEyebrow")}</span>
        <h2 id="grammar-lesson-title">${escapeText(topic.title)}</h2>
        <p>${escapeText(mental)}</p>
        <div class="grammar-hero-formula"><span>${t("grammar.corePattern")}</span><code>${escapeText(lessonData.heroFormula || lessonData.forms[0].formula)}</code></div>
      </header>
      ${lessonBodyHTML(lessonData, t)}
    </article>`;

  document.getElementById("grammar-lesson-back")?.addEventListener("click", () => {
    grammarState.topicId = "";
    renderGrammarContent(t);
  });
}

function lessonBodyHTML(item, t) {
  const locale = getI18n().locale;
  return `<div class="grammar-lesson-body">
    ${item.forms.length ? lessonSection(t("grammar.form"), t("grammar.formCopy"), `<div class="grammar-form-grid grammar-form-grid-${item.forms.length}">${item.forms.map((entry) => `<article class="grammar-form-card"><span>${escapeText(localizeGrammarValue(entry.label, locale))}</span><code>${escapeText(entry.formula)}</code><p>${escapeText(entry.example)}</p>${entry.note ? `<small>${escapeText(localizeGrammarValue(entry.note, locale))}</small>` : ""}</article>`).join("")}</div>`, "grammar-form-section") : ""}
    ${item.uses.length ? lessonSection(t("grammar.whenToUse"), t("grammar.whenToUseCopy"), `<div class="grammar-use-grid">${item.uses.map((entry) => `<article class="grammar-use-card"><strong>${escapeText(localizeGrammarValue(entry.title, locale))}</strong><p>${escapeText(localizeGrammarValue(entry.copy, locale))}</p><blockquote>${escapeText(entry.example)}</blockquote></article>`).join("")}</div>`) : ""}
    ${item.markers.length ? lessonSection(t("grammar.signalWords"), t("grammar.signalWordsCopy"), `<div class="grammar-marker-list">${item.markers.map((marker) => `<code>${escapeText(marker)}</code>`).join("")}</div>`) : ""}
    ${item.comparisons.length ? lessonSection(t("grammar.compareWith"), t("grammar.compareCopy"), `<div class="grammar-compare-list">${item.comparisons.map((entry) => comparisonHTML(entry, locale)).join("")}</div>`) : ""}
    ${item.mistakes.length ? lessonSection(t("grammar.commonMistakes"), t("grammar.commonMistakesCopy"), `<div class="grammar-mistake-list">${item.mistakes.map((entry) => mistakeHTML(entry, locale, t)).join("")}</div>`, "grammar-mistakes-section") : ""}
    ${item.notes.length ? lessonSection(t("grammar.notes"), "", `<div class="grammar-note-list">${item.notes.map((entry) => `<p><svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#info"></use></svg><span>${escapeText(localizeGrammarValue(entry, locale))}</span></p>`).join("")}</div>`) : ""}
    ${item.quickCheck ? quickCheckHTML(item.quickCheck, locale, t) : ""}
  </div>`;
}

function lessonSection(title, copy, body, className = "") {
  return `<section class="grammar-lesson-section ${className}"><header><h3>${escapeText(title)}</h3>${copy ? `<p>${escapeText(copy)}</p>` : ""}</header>${body}</section>`;
}

function comparisonHTML(entry, locale) {
  return `<article class="grammar-compare-card">
    <h4>${escapeText(localizeGrammarValue(entry.title, locale))}</h4>
    <div class="grammar-compare-sides">
      ${compareSide(entry.left, locale)}
      ${compareSide(entry.right, locale)}
    </div>
    <p class="grammar-compare-rule">${escapeText(localizeGrammarValue(entry.rule, locale))}</p>
  </article>`;
}

function compareSide(side, locale) {
  return `<div><strong>${escapeText(side.label || "")}</strong><code>${escapeText(side.example || "")}</code>${side.meaning ? `<span>${escapeText(localizeGrammarValue(side.meaning, locale))}</span>` : ""}</div>`;
}

function mistakeHTML(entry, locale, t) {
  return `<article class="grammar-mistake-card">
    <div><span class="grammar-wrong">${t("grammar.incorrect")}</span><code>${escapeText(entry.wrong)}</code></div>
    <div><span class="grammar-right">${t("grammar.correct")}</span><code>${escapeText(entry.right)}</code></div>
    <p>${escapeText(localizeGrammarValue(entry.why, locale))}</p>
  </article>`;
}

function quickCheckHTML(item, locale, t) {
  return `<section class="grammar-quick-check"><span class="eyebrow">${t("grammar.quickCheck")}</span><h3>${escapeText(localizeGrammarValue(item.prompt, locale))}</h3><details><summary>${t("grammar.showAnswer")}<svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#chevron-down"></use></svg></summary><div><strong>${escapeText(item.answer)}</strong><p>${escapeText(localizeGrammarValue(item.why, locale))}</p></div></details></section>`;
}

function renderGrammarPractice(content, t) {
  const locale = getI18n().locale;
  const deck = rankedGrammarPractice(grammarMistakes);
  if (!deck.length) return;
  if (grammarState.practiceIndex >= deck.length) grammarState.practiceIndex = 0;
  const item = deck[grammarState.practiceIndex];
  const topic = GRAMMAR_TOPICS.find((entry) => entry.id === item.topicId);
  content.innerHTML = `
    <section class="grammar-practice" aria-labelledby="grammar-practice-title">
      <header class="grammar-practice-head"><div><span class="eyebrow">${t("grammar.practiceEyebrow")}</span><h2 id="grammar-practice-title">${t("grammar.practiceTitle")}</h2><p>${t("grammar.practiceCopy")}</p></div><a class="ghost" href="#/mistakes">${t("grammar.openMistakes")}</a></header>
      <div class="grammar-practice-session"><span>${t("grammar.practiceQuestion", { current: grammarState.practiceIndex + 1, total: deck.length })}</span><span>${t("grammar.practiceScore", { correct: grammarState.practiceCorrect, answered: grammarState.practiceTotal })}</span></div>
      <article class="grammar-practice-card">
        <div class="grammar-practice-context"><span>${escapeText(topic?.title || item.topicId)}</span>${item.contrastKey ? `<small>${t("grammar.practiceContrast")}</small>` : ""}</div>
        <h3>${escapeText(localizeGrammarPractice(item.prompt, locale))}</h3>
        <div class="grammar-practice-choices">${item.choices.map((choice) => {
          const selected = grammarState.practiceSelected === choice;
          const correct = grammarState.practiceAnswered && choice === item.answer;
          const wrong = grammarState.practiceAnswered && selected && choice !== item.answer;
          return `<button type="button" class="grammar-practice-choice${correct ? " correct" : wrong ? " incorrect" : grammarState.practiceAnswered ? " dimmed" : ""}" data-grammar-practice-answer="${escapeText(choice)}" ${grammarState.practiceAnswered ? "disabled" : ""}>${escapeText(choice)}</button>`;
        }).join("")}</div>
        ${grammarState.practiceAnswered ? `<div class="grammar-practice-feedback ${grammarState.practiceSelected === item.answer ? "correct" : "incorrect"}" role="status"><span>${grammarState.practiceSelected === item.answer ? t("grammar.correct") : t("grammar.incorrect")}</span><strong>${escapeText(item.answer)}</strong><p>${escapeText(localizeGrammarPractice(item.explanation, locale))}</p><div><a class="secondary" href="#/grammar" data-grammar-open-topic="${escapeText(item.topicId)}">${t("grammar.reviewLesson")}</a><button type="button" class="primary" id="grammar-practice-next">${t("grammar.nextQuestion")} <span aria-hidden="true">→</span></button></div></div>` : ""}
      </article>
    </section>`;
  bindGrammarPractice(item, deck, t);
}

function bindGrammarPractice(item, deck, t) {
  for (const button of document.querySelectorAll("[data-grammar-practice-answer]")) {
    button.addEventListener("click", () => {
      if (grammarState.practiceAnswered) return;
      const selected = button.dataset.grammarPracticeAnswer || "";
      const correct = selected === item.answer;
      grammarState.practiceSelected = selected;
      grammarState.practiceAnswered = true;
      grammarState.practiceTotal += 1;
      if (correct) grammarState.practiceCorrect += 1;
      void grammarSend?.("practice.event.record", { event: practiceEvent({ domain: "GRAMMAR", activity: "MULTIPLE_CHOICE", targetKey: item.topicId, contrastKey: item.contrastKey, correct, metadata: { exercise_id: item.id } }) }).catch(() => {});
      renderGrammarContent(t);
    });
  }
  document.getElementById("grammar-practice-next")?.addEventListener("click", () => {
    grammarState.practiceIndex = (grammarState.practiceIndex + 1) % deck.length;
    grammarState.practiceAnswered = false;
    grammarState.practiceSelected = "";
    renderGrammarContent(t);
  });
  document.querySelector("[data-grammar-open-topic]")?.addEventListener("click", (event) => {
    event.preventDefault();
    grammarState.section = "learn";
    grammarState.topicId = event.currentTarget.dataset.grammarOpenTopic || "";
    grammarState.groupId = groupForTopic(grammarState.topicId)?.id || "";
    renderGrammarView({ view: document.getElementById("view"), send: grammarSend });
  });
}

function renderGrammarProduction(content, t) {
  const locale = getI18n().locale;
  const deck = rankedGrammarTransforms(grammarWritingMistakes);
  if (!deck.length) return;
  if (grammarState.produceIndex >= deck.length) grammarState.produceIndex = 0;
  const item = deck[grammarState.produceIndex];
  const topic = GRAMMAR_TOPICS.find((entry) => entry.id === item.topicId);
  const correct = grammarState.produceChecked && checkTransformationAnswer(grammarState.produceAnswer, item.answers);
  content.innerHTML = `
    <section class="grammar-production" aria-labelledby="grammar-production-title">
      <header class="grammar-practice-head"><div><span class="eyebrow">${t("grammar.produceEyebrow")}</span><h2 id="grammar-production-title">${t("grammar.produceTitle")}</h2><p>${t("grammar.produceCopy")}</p></div><a class="ghost" href="#/mistakes">${t("grammar.openMistakes")}</a></header>
      <div class="grammar-practice-session"><span>${t("grammar.produceQuestion", { current: grammarState.produceIndex + 1, total: deck.length })}</span><span>${t("grammar.practiceScore", { correct: grammarState.produceCorrect, answered: grammarState.produceTotal })}</span></div>
      <article class="grammar-production-card">
        <div class="grammar-practice-context"><span>${escapeText(topic?.title || item.topicId)}</span><small>${t("grammar.rewriteTask")}</small></div>
        <div class="grammar-production-prompt"><p>${escapeText(localizeProductionValue(item.instruction, locale))}</p><blockquote>${escapeText(item.source)}</blockquote></div>
        <form id="grammar-production-form" class="grammar-production-form">
          <label for="grammar-production-answer">${t("grammar.yourRewrite")}</label>
          <textarea id="grammar-production-answer" rows="3" autocomplete="off" spellcheck="false" ${grammarState.produceChecked ? "disabled" : ""}>${escapeText(grammarState.produceAnswer)}</textarea>
          ${!grammarState.produceChecked ? `<button class="primary" type="submit">${t("grammar.checkRewrite")}</button>` : ""}
        </form>
        ${grammarState.produceChecked ? `<div class="grammar-production-feedback ${correct ? "correct" : "incorrect"}" role="status"><span>${correct ? t("grammar.correct") : t("grammar.incorrect")}</span><strong>${escapeText(item.model)}</strong><p>${escapeText(localizeProductionValue(item.explanation, locale))}</p><div><button type="button" class="secondary" id="grammar-production-try" ${correct ? "hidden" : ""}>${t("grammar.tryAgainRewrite")}</button><button type="button" class="primary" id="grammar-production-next">${t("grammar.nextQuestion")}</button></div></div>` : ""}
      </article>
    </section>`;
  bindGrammarProduction(item, deck, t);
}

function bindGrammarProduction(item, deck, t) {
  document.getElementById("grammar-production-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    if (grammarState.produceChecked) return;
    const answer = document.getElementById("grammar-production-answer")?.value || "";
    if (!answer.trim()) return;
    const correct = checkTransformationAnswer(answer, item.answers);
    grammarState.produceAnswer = answer;
    grammarState.produceChecked = true;
    grammarState.produceTotal += 1;
    if (correct) grammarState.produceCorrect += 1;
    void grammarSend?.("practice.event.record", { event: practiceEvent({ domain: "WRITING", activity: "GRAMMAR_TRANSFORM", targetKey: `transform:${item.id}`, correct, metadata: { drill_id: item.id } }) }).catch(() => {});
    renderGrammarContent(t);
  });
  document.getElementById("grammar-production-try")?.addEventListener("click", () => {
    grammarState.produceAnswer = "";
    grammarState.produceChecked = false;
    renderGrammarContent(t);
  });
  document.getElementById("grammar-production-next")?.addEventListener("click", () => {
    grammarState.produceIndex = (grammarState.produceIndex + 1) % deck.length;
    grammarState.produceAnswer = "";
    grammarState.produceChecked = false;
    renderGrammarContent(t);
  });
}

function renderSearchResults(content, t) {
  const matches = filterGrammarTopics({ query: grammarState.query });
  if (!matches.length) {
    content.innerHTML = `<section class="grammar-empty"><svg class="ui-icon lg" aria-hidden="true"><use href="icons.svg#search"></use></svg><div><strong>${t("grammar.emptyTitle")}</strong><p>${t("grammar.emptyCopy")}</p></div></section>`;
    return;
  }
  const groups = GRAMMAR_GROUPS.map((group) => {
    const ids = new Set(grammarGroupTopics(group.id).map((item) => item.id));
    return { group, topics: matches.filter((item) => ids.has(item.id)) };
  }).filter((item) => item.topics.length);
  content.innerHTML = `
    <section class="grammar-search-results" aria-labelledby="grammar-search-title">
      <header class="grammar-section-heading"><div><span class="eyebrow">${t("grammar.searchResultsEyebrow")}</span><h2 id="grammar-search-title">${escapeText(t("grammar.searchResultsTitle", { count: matches.length }))}</h2><p class="muted">${t("grammar.searchResultsCopy")}</p></div></header>
      <div class="grammar-search-groups">${groups.map(({ group, topics }) => `<section class="grammar-search-group"><header><strong>${escapeText(t(group.titleKey))}</strong><span>${escapeText(t("grammar.topicCount", { count: topics.length }))}</span></header><div class="grammar-topic-list">${topics.map((item) => topicRow(item, t)).join("")}</div></section>`).join("")}</div>
    </section>`;
  bindTopicCards(t);
}

function bindGroupCards(t) {
  for (const button of document.querySelectorAll("[data-grammar-group]")) {
    button.addEventListener("click", () => {
      grammarState.groupId = button.dataset.grammarGroup || "";
      grammarState.topicId = "";
      renderGrammarContent(t);
      scrollGrammarContent();
    });
  }
}

function bindTopicCards(t) {
  for (const button of document.querySelectorAll("[data-grammar-topic]")) {
    button.addEventListener("click", () => {
      const topicId = button.dataset.grammarTopic || "";
      const owner = groupForTopic(topicId);
      if (owner) grammarState.groupId = owner.id;
      grammarState.topicId = topicId;
      grammarState.query = "";
      const search = document.getElementById("grammar-search");
      if (search) search.value = "";
      syncSearchClear();
      renderGrammarContent(t);
      scrollGrammarContent();
    });
  }
}

function groupForTopic(topicId) {
  return GRAMMAR_GROUPS.find((group) => group.subgroups.some((subgroup) => subgroup.topicIds.includes(topicId))) || null;
}

function scrollGrammarContent() {
  document.getElementById("grammar-content")?.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

function syncSearchClear() {
  const clear = document.getElementById("grammar-search-clear");
  if (clear) clear.hidden = !grammarState.query;
}

function prefersReducedMotion() {
  return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
}

function escapeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}
