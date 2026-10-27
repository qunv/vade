import { getI18n } from "./i18n.js";
import { GRAMMAR_GROUPS, GRAMMAR_TOPICS, canonicalGrammarTopicId, filterGrammarTopics, grammarGroupTopics, grammarTopic } from "./grammar-map.js";
import { grammarGroupGuide, grammarLesson, localizeGrammarValue } from "./grammar-lessons.js";
import { grammarPracticeForTopic, localizeGrammarPractice, rankedGrammarPractice } from "./grammar-practice.js";
import { checkGrammarQuickAnswer, grammarStartRecommendation } from "./grammar-journey.js";
import { practiceEvent } from "./learning-signals.js";
import { checkTransformationAnswer, grammarTransformsForTopic, localizeProductionValue, rankedGrammarTransforms } from "./production-practice.js";
import { grammarRoute } from "./router.js";

const GRAMMAR_JOURNEY_KEY = "grammar.journey";

let grammarState = newGrammarState();
let grammarSend = null;
let grammarMistakes = [];
let grammarWritingMistakes = [];
let grammarJourney = { lastTopicId: "" };

function newGrammarState() {
  return {
    query: "", groupId: "", topicId: "", section: "learn",
    practiceIndex: 0, practiceAnswered: false, practiceSelected: "", practiceCorrect: 0, practiceTotal: 0, practiceComplete: false,
    produceIndex: 0, produceAnswer: "", produceChecked: false, produceCorrect: 0, produceTotal: 0, produceComplete: false,
    quickCheckAnswer: "", quickCheckChecked: false, quickCheckCorrect: false
  };
}

export async function renderGrammarView({ view, send, initialSection = "", initialTopicId = "", initialGroupId = "" }) {
  grammarSend = send;
  const section = ["learn", "practice", "produce"].includes(initialSection) ? initialSection : "learn";
  const topicId = canonicalGrammarTopicId(initialTopicId);
  const routeGroup = GRAMMAR_GROUPS.find((item) => item.id === initialGroupId)?.id || "";
  const topicGroup = topicId ? groupForTopic(topicId)?.id || "" : "";
  grammarState = { ...newGrammarState(), section, topicId, groupId: topicGroup || routeGroup };

  const [grammarResponse, writingResponse, journey] = await Promise.all([
    send?.("practice.mistakes", { query: { domain: "GRAMMAR", limit: 50 } }).catch(() => ({ items: [] })),
    send?.("practice.mistakes", { query: { domain: "WRITING", limit: 50 } }).catch(() => ({ items: [] })),
    loadGrammarJourney()
  ]);
  grammarMistakes = grammarResponse?.items || [];
  grammarWritingMistakes = writingResponse?.items || [];
  grammarJourney = journey;

  const t = (key, params = {}) => getI18n().t(key, params);
  const nested = Boolean(grammarState.topicId || grammarState.groupId);
  view.innerHTML = `
    <main class="grammar-page${nested ? " grammar-page-nested" : ""}">
      ${nested ? "" : `<header class="page-head grammar-page-head"><div><span class="eyebrow">${t("grammar.eyebrow")}</span><h1>${t("grammar.title")}</h1><p class="muted">${t("grammar.description")}</p></div></header>`}
      ${grammarModeTabsHTML(t)}
      <div id="grammar-content"></div>
    </main>`;

  renderGrammarContent(t);
  if (grammarState.topicId && grammarState.section === "learn") void rememberGrammarTopic(grammarState.topicId);
}

function grammarModeTabsHTML(t) {
  return `<nav class="grammar-mode-tabs" role="tablist" aria-label="${escapeText(t("grammar.modeA11y"))}">
    ${grammarModeTab("learn", t("grammar.learn"))}
    ${grammarModeTab("practice", t("grammar.adaptivePractice"))}
    ${grammarModeTab("produce", t("grammar.rewritePractice"))}
  </nav>`;
}

function grammarModeTab(section, label) {
  const contextualTopic = grammarState.topicId || "";
  const href = grammarRoute({ topicId: contextualTopic, tab: section === "learn" ? "" : section });
  return `<a role="tab" class="grammar-mode-tab ${grammarState.section === section ? "active" : ""}" data-grammar-section="${section}" href="${href}" aria-selected="${grammarState.section === section}">${escapeText(label)}</a>`;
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
  const recommendation = grammarStartRecommendation({ mistakes: grammarMistakes, lastTopicId: grammarJourney.lastTopicId });
  const recommendedTopic = grammarTopic(recommendation.topicId);
  content.innerHTML = `
    ${recommendedTopic ? grammarStartCardHTML(recommendation, recommendedTopic, t) : ""}
    <section class="grammar-index" aria-labelledby="grammar-index-title">
      <header class="grammar-section-heading"><div><span class="eyebrow">${t("grammar.browseEyebrow")}</span><h2 id="grammar-index-title">${t("grammar.browseTitle")}</h2><p class="muted">${t("grammar.browseCopy")}</p></div></header>
      ${grammarSearchControlHTML(false, t)}
      <div class="grammar-group-grid">${GRAMMAR_GROUPS.map((group) => groupCard(group, t)).join("")}</div>
    </section>`;
  bindGrammarSearch(t);
}

function grammarStartCardHTML(recommendation, topic, t) {
  const mode = recommendation.mode;
  const title = mode === "recover" ? t("grammar.startRecoverTitle") : mode === "continue" ? t("grammar.startContinueTitle") : t("grammar.startNewTitle");
  const copy = mode === "recover"
    ? t("grammar.startRecoverCopy", { count: Number(recommendation.evidence?.recent_wrong || 0) })
    : mode === "continue" ? t("grammar.startContinueCopy") : t("grammar.startNewCopy");
  const eyebrow = mode === "recover" ? t("grammar.startRecoverEyebrow") : mode === "continue" ? t("grammar.startContinueEyebrow") : t("grammar.startNewEyebrow");
  return `<section class="grammar-start-card" data-grammar-start-mode="${mode}" aria-labelledby="grammar-start-title">
    <div class="grammar-start-copy"><span class="eyebrow">${eyebrow}</span><h2 id="grammar-start-title">${escapeText(title)}</h2><p>${escapeText(copy)}</p></div>
    <div class="grammar-start-topic"><span>${escapeText(topic.title)}</span><small>${escapeText(topic.summary)}</small></div>
    <a class="primary grammar-start-action" href="${grammarRoute({ topicId: topic.id })}">${mode === "recover" ? t("grammar.reviewDistinction") : mode === "continue" ? t("grammar.continueLesson") : t("grammar.startLesson")}</a>
  </section>`;
}

function grammarSearchControlHTML(open, t) {
  return `<details class="grammar-search-disclosure"${open ? " open" : ""}>
    <summary><svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#search"></use></svg><span>${t("grammar.searchGrammar")}</span><svg class="ui-icon sm grammar-search-chevron" aria-hidden="true"><use href="icons.svg#chevron-down"></use></svg></summary>
    <label class="grammar-search-field">
      <span class="sr-only">${t("grammar.searchA11y")}</span>
      <svg class="ui-icon" aria-hidden="true"><use href="icons.svg#search"></use></svg>
      <input id="grammar-search" type="search" value="${escapeText(grammarState.query)}" placeholder="${escapeText(t("grammar.searchPlaceholder"))}" autocomplete="off" spellcheck="false">
      <button id="grammar-search-clear" type="button" class="grammar-search-clear"${grammarState.query ? "" : " hidden"}>${t("grammar.clear")}</button>
    </label>
  </details>`;
}

function bindGrammarSearch(t) {
  const search = document.getElementById("grammar-search");
  search?.addEventListener("input", () => {
    grammarState.query = search.value;
    grammarState.topicId = "";
    grammarState.groupId = "";
    renderGrammarContent(t);
    const next = document.getElementById("grammar-search");
    if (next) {
      next.focus({ preventScroll: true });
      next.setSelectionRange(next.value.length, next.value.length);
    }
  });
  document.getElementById("grammar-search-clear")?.addEventListener("click", () => {
    grammarState.query = "";
    renderGrammarContent(t);
    document.querySelector(".grammar-search-disclosure")?.setAttribute("open", "");
    document.getElementById("grammar-search")?.focus({ preventScroll: true });
  });
}

function groupCard(group, t) {
  return `<a class="grammar-group-card" href="${grammarRoute({ groupId: group.id })}" data-grammar-group="${escapeText(group.id)}">
    <div class="grammar-group-card-copy"><h3>${escapeText(t(group.titleKey))}</h3><p>${escapeText(t(group.descriptionKey))}</p><div class="grammar-subgroup-preview" aria-label="${escapeText(t("grammar.contains"))}">${group.subgroups.map((item) => `<span>${escapeText(t(item.titleKey))}</span>`).join("")}</div></div>
    <div class="grammar-group-card-foot"><strong>${t("grammar.openGroup")} <span aria-hidden="true">→</span></strong></div>
  </a>`;
}

function renderGroupDetail(content, t) {
  const group = GRAMMAR_GROUPS.find((item) => item.id === grammarState.groupId);
  if (!group) {
    location.hash = grammarRoute();
    return;
  }
  const guide = grammarGroupGuide(group.id);
  content.innerHTML = `<section class="grammar-group-detail" aria-labelledby="grammar-group-title">
    <a class="grammar-back" href="${grammarRoute()}"><svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#arrow-left"></use></svg>${t("grammar.backGroups")}</a>
    <header class="grammar-detail-hero"><div><span class="eyebrow">${t("grammar.grammarGroup")}</span><h2 id="grammar-group-title">${escapeText(t(group.titleKey))}</h2><p>${escapeText(t(group.descriptionKey))}</p></div></header>
    ${guide ? groupGuideHTML(guide, t) : ""}
    <div class="grammar-subgroup-list">${group.subgroups.map((subgroup, index) => subgroupDisclosure(group, subgroup, index, t)).join("")}</div>
  </section>`;
}

function groupGuideHTML(guide, t) {
  const locale = getI18n().locale;
  return `<section class="grammar-guide grammar-guide-compact" aria-labelledby="grammar-guide-title">
    <div class="grammar-guide-head"><span class="eyebrow">${t("grammar.mentalModel")}</span><h3 id="grammar-guide-title">${escapeText(localizeGrammarValue(guide.title, locale))}</h3></div>
    <div class="grammar-guide-anchor-strip">${guide.rows.map((row) => `<span><strong>${escapeText(row.label)}</strong><small>${escapeText(localizeGrammarValue(row.cue, locale))}</small></span>`).join("")}</div>
    <details class="grammar-guide-details"><summary>${t("grammar.seeFullMentalModel")}<svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#chevron-down"></use></svg></summary><p class="grammar-guide-copy">${escapeText(localizeGrammarValue(guide.copy, locale))}</p><div class="grammar-guide-grid">${guide.rows.map((row) => `<article><strong>${escapeText(row.label)}</strong><span>${escapeText(localizeGrammarValue(row.cue, locale))}</span><code>${escapeText(row.formula)}</code></article>`).join("")}</div></details>
  </section>`;
}

function subgroupDisclosure(group, subgroup, index, t) {
  const topics = grammarGroupTopics(group.id, subgroup.id);
  return `<details class="grammar-subgroup"${index === 0 ? " open" : ""}>
    <summary><div><strong>${escapeText(t(subgroup.titleKey))}</strong><span>${escapeText(t("grammar.topicCount", { count: topics.length }))}</span></div><svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#chevron-down"></use></svg></summary>
    <div class="grammar-topic-list">${topics.map((item) => topicRow(item, t)).join("")}</div>
  </details>`;
}

function topicRow(item, t) {
  const locale = getI18n().locale;
  const lessonData = grammarLesson(item.id);
  const mental = lessonData ? localizeGrammarValue(lessonData.mentalModel, locale) : item.summary;
  const formula = lessonData?.heroFormula || lessonData?.forms?.[0]?.formula || item.pattern || "";
  return `<a class="grammar-topic" href="${grammarRoute({ topicId: item.id })}" data-grammar-topic="${escapeText(item.id)}"><div class="grammar-topic-copy"><strong>${escapeText(item.title)}</strong><p>${escapeText(mental)}</p>${formula ? `<code>${escapeText(formula)}</code>` : ""}</div><span class="grammar-topic-action">${t("grammar.openLesson")}<svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#chevron-right"></use></svg></span></a>`;
}

function renderTopicLesson(content, t) {
  const topic = grammarTopic(grammarState.topicId);
  const lessonData = topic ? grammarLesson(topic.id) : null;
  if (!topic || !lessonData) {
    location.hash = grammarRoute();
    return;
  }
  const group = groupForTopic(topic.id);
  const locale = getI18n().locale;
  const mental = localizeGrammarValue(lessonData.mentalModel, locale);
  content.innerHTML = `<article class="grammar-lesson" aria-labelledby="grammar-lesson-title">
    <a class="grammar-back" href="${group ? grammarRoute({ groupId: group.id }) : grammarRoute()}"><svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#arrow-left"></use></svg>${group ? escapeText(t(group.titleKey)) : t("grammar.backGroups")}</a>
    <header class="grammar-lesson-hero"><span class="eyebrow">${t("grammar.lessonEyebrow")}</span><h2 id="grammar-lesson-title">${escapeText(topic.title)}</h2><p>${escapeText(mental)}</p><div class="grammar-hero-formula"><span>${t("grammar.corePattern")}</span><code>${escapeText(lessonData.heroFormula || lessonData.forms[0].formula)}</code></div></header>
    ${lessonBodyHTML(topic, lessonData, t)}
  </article>`;
  bindQuickCheck(topic, lessonData, t);
}

function lessonBodyHTML(topic, item, t) {
  const locale = getI18n().locale;
  const core = [
    item.forms.length ? lessonSection(t("grammar.form"), t("grammar.formCopy"), `<div class="grammar-form-grid grammar-form-grid-${item.forms.length}">${item.forms.map((entry) => `<article class="grammar-form-card"><span>${escapeText(localizeGrammarValue(entry.label, locale))}</span><code>${escapeText(entry.formula)}</code><p>${escapeText(entry.example)}</p>${entry.note ? `<small>${escapeText(localizeGrammarValue(entry.note, locale))}</small>` : ""}</article>`).join("")}</div>`, "grammar-form-section") : "",
    item.uses.length ? lessonSection(t("grammar.whenToUse"), t("grammar.whenToUseCopy"), `<div class="grammar-use-grid">${item.uses.map((entry) => `<article class="grammar-use-card"><strong>${escapeText(localizeGrammarValue(entry.title, locale))}</strong><p>${escapeText(localizeGrammarValue(entry.copy, locale))}</p><blockquote>${escapeText(entry.example)}</blockquote></article>`).join("")}</div>`) : "",
    item.comparisons.length ? lessonSection(t("grammar.compareWith"), t("grammar.compareCopy"), `<div class="grammar-compare-list">${item.comparisons.map((entry) => comparisonHTML(entry, locale)).join("")}</div>`) : ""
  ].join("");
  return `<div class="grammar-lesson-body">
    <section class="grammar-core" aria-label="${escapeText(t("grammar.coreLesson"))}">${core}</section>
    ${quickCheckHTML(topic, item.quickCheck, locale, t)}
    ${grammarState.quickCheckChecked ? lessonStopHTML(topic, item, mentalSummary(item, locale), t) : ""}
    ${deepenHTML(item, locale, t)}
  </div>`;
}

function mentalSummary(item, locale) {
  return localizeGrammarValue(item.mentalModel, locale);
}

function lessonSection(title, copy, body, className = "") {
  return `<section class="grammar-lesson-section ${className}"><header><h3>${escapeText(title)}</h3>${copy ? `<p>${escapeText(copy)}</p>` : ""}</header>${body}</section>`;
}

function deepenHTML(item, locale, t) {
  const body = `
    ${item.markers.length ? lessonSection(t("grammar.signalWords"), t("grammar.signalWordsCopy"), `<div class="grammar-marker-list">${item.markers.map((marker) => `<code>${escapeText(marker)}</code>`).join("")}</div>`) : ""}
    ${item.mistakes.length ? lessonSection(t("grammar.commonMistakes"), t("grammar.commonMistakesCopy"), `<div class="grammar-mistake-list">${item.mistakes.map((entry) => mistakeHTML(entry, locale, t)).join("")}</div>`, "grammar-mistakes-section") : ""}
    ${item.notes.length ? lessonSection(t("grammar.notes"), "", `<div class="grammar-note-list">${item.notes.map((entry) => `<p><svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#info"></use></svg><span>${escapeText(localizeGrammarValue(entry, locale))}</span></p>`).join("")}</div>`) : ""}`;
  if (!body.trim()) return "";
  return `<details class="grammar-deepen"><summary><div><span class="eyebrow">${t("common.optional")}</span><strong>${t("grammar.deepenTitle")}</strong><small>${t("grammar.deepenCopy")}</small></div><svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#chevron-down"></use></svg></summary><div class="grammar-deepen-body">${body}</div></details>`;
}

function comparisonHTML(entry, locale) {
  return `<article class="grammar-compare-card"><h4>${escapeText(localizeGrammarValue(entry.title, locale))}</h4><div class="grammar-compare-sides">${compareSide(entry.left, locale)}${compareSide(entry.right, locale)}</div><p class="grammar-compare-rule">${escapeText(localizeGrammarValue(entry.rule, locale))}</p></article>`;
}

function compareSide(side, locale) {
  return `<div><strong>${escapeText(side.label || "")}</strong><code>${escapeText(side.example || "")}</code>${side.meaning ? `<span>${escapeText(localizeGrammarValue(side.meaning, locale))}</span>` : ""}</div>`;
}

function mistakeHTML(entry, locale, t) {
  return `<article class="grammar-mistake-card"><div><span class="grammar-wrong">${t("grammar.incorrect")}</span><code>${escapeText(entry.wrong)}</code></div><div><span class="grammar-right">${t("grammar.correct")}</span><code>${escapeText(entry.right)}</code></div><p>${escapeText(localizeGrammarValue(entry.why, locale))}</p></article>`;
}

function quickCheckHTML(topic, item, locale, t) {
  if (!item) return "";
  const feedback = grammarState.quickCheckChecked
    ? `<div class="grammar-quick-feedback ${grammarState.quickCheckCorrect ? "correct" : "incorrect"}" id="grammar-quick-feedback" role="status" tabindex="-1"><span>${grammarState.quickCheckCorrect ? t("grammar.correct") : t("grammar.notQuite")}</span><strong>${escapeText(item.answer)}</strong><p>${escapeText(localizeGrammarValue(item.why, locale))}</p>${grammarState.quickCheckCorrect ? "" : `<button type="button" class="secondary" id="grammar-quick-retry">${t("common.tryAgain")}</button>`}</div>`
    : "";
  return `<section class="grammar-quick-check" data-grammar-quick-topic="${escapeText(topic.id)}"><span class="eyebrow">${t("grammar.quickCheck")}</span><h3>${escapeText(localizeGrammarValue(item.prompt, locale))}</h3><form id="grammar-quick-check-form"><label for="grammar-quick-answer">${t("grammar.typeAnswer")}</label><div><input id="grammar-quick-answer" type="text" autocomplete="off" spellcheck="false" value="${escapeText(grammarState.quickCheckAnswer)}" ${grammarState.quickCheckChecked ? "disabled" : ""}><button class="primary" type="submit" ${grammarState.quickCheckChecked ? "hidden" : ""}>${t("grammar.checkAnswer")}</button></div></form>${feedback}</section>`;
}

function bindQuickCheck(topic, item, t) {
  document.getElementById("grammar-quick-check-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    if (grammarState.quickCheckChecked) return;
    const answer = document.getElementById("grammar-quick-answer")?.value || "";
    if (!answer.trim()) return;
    const correct = checkGrammarQuickAnswer(answer, item.quickCheck.answer);
    grammarState.quickCheckAnswer = answer;
    grammarState.quickCheckChecked = true;
    grammarState.quickCheckCorrect = correct;
    void grammarSend?.("practice.event.record", { event: practiceEvent({ domain: "GRAMMAR", activity: "QUICK_CHECK", targetKey: topic.id, correct, metadata: { lesson_id: topic.id } }) }).catch(() => {});
    renderGrammarContent(t);
    document.getElementById("grammar-quick-feedback")?.focus?.({ preventScroll: true });
    document.getElementById("grammar-quick-feedback")?.scrollIntoView({ block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  });
  document.getElementById("grammar-quick-retry")?.addEventListener("click", () => {
    grammarState.quickCheckAnswer = "";
    grammarState.quickCheckChecked = false;
    grammarState.quickCheckCorrect = false;
    renderGrammarContent(t);
    document.getElementById("grammar-quick-answer")?.focus({ preventScroll: true });
  });
}

function lessonStopHTML(topic, item, mental, t) {
  const practiceCount = grammarPracticeForTopic(topic.id).length;
  const produceCount = grammarTransformsForTopic(topic.id).length;
  return `<section class="grammar-lesson-stop" aria-labelledby="grammar-stop-title"><span class="eyebrow">${t("grammar.enoughEyebrow")}</span><h3 id="grammar-stop-title">${t("grammar.enoughTitle")}</h3><p>${escapeText(mental)}</p><div class="grammar-stop-anchor"><span>${t("grammar.keepPattern")}</span><code>${escapeText(item.heroFormula || item.forms[0].formula)}</code></div><small>${t("grammar.enoughCopy")}</small><div class="grammar-stop-actions">${practiceCount ? `<a class="primary" href="${grammarRoute({ topicId: topic.id, tab: "practice" })}">${t("grammar.practiceThis")}</a>` : ""}${produceCount ? `<a class="secondary" href="${grammarRoute({ topicId: topic.id, tab: "produce" })}">${t("grammar.tryRewrite")}</a>` : ""}</div></section>`;
}

function renderGrammarPractice(content, t) {
  const locale = getI18n().locale;
  const contextual = Boolean(grammarState.topicId);
  const scopedTopic = contextual ? grammarTopic(grammarState.topicId) : null;
  const deck = contextual ? grammarPracticeForTopic(grammarState.topicId, grammarMistakes) : rankedGrammarPractice(grammarMistakes);
  if (contextual && grammarState.practiceComplete) return renderScopedPracticeComplete(content, scopedTopic, "practice", t);
  if (!deck.length) return renderNoScopedPractice(content, scopedTopic, "practice", t);
  if (grammarState.practiceIndex >= deck.length) grammarState.practiceIndex = 0;
  const item = deck[grammarState.practiceIndex];
  const topic = grammarTopic(item.topicId);
  content.innerHTML = `<section class="grammar-practice" aria-labelledby="grammar-practice-title">
    ${contextual ? `<a class="grammar-back" href="${grammarRoute({ topicId: scopedTopic?.id })}"><svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#arrow-left"></use></svg>${t("grammar.backLesson")}</a>` : ""}
    <header class="grammar-practice-head"><div><span class="eyebrow">${contextual ? t("grammar.contextPracticeEyebrow") : t("grammar.practiceEyebrow")}</span><h2 id="grammar-practice-title">${contextual ? t("grammar.contextPracticeTitle", { topic: scopedTopic?.title || "" }) : t("grammar.practiceTitle")}</h2><p>${contextual ? t("grammar.contextPracticeCopy") : t("grammar.adaptiveCopy")}</p></div>${contextual ? "" : `<a class="ghost" href="#/mistakes">${t("grammar.openMistakes")}</a>`}</header>
    <div class="grammar-practice-session"><span>${t("grammar.practiceQuestion", { current: grammarState.practiceIndex + 1, total: deck.length })}</span><span>${t("grammar.practiceScore", { correct: grammarState.practiceCorrect, answered: grammarState.practiceTotal })}</span></div>
    <article class="grammar-practice-card"><div class="grammar-practice-context"><span>${escapeText(topic?.title || item.topicId)}</span>${item.contrastKey ? `<small>${t("grammar.practiceContrast")}</small>` : ""}</div><h3>${escapeText(localizeGrammarPractice(item.prompt, locale))}</h3><div class="grammar-practice-choices">${item.choices.map((choice) => { const selected = grammarState.practiceSelected === choice; const correct = grammarState.practiceAnswered && choice === item.answer; const wrong = grammarState.practiceAnswered && selected && choice !== item.answer; return `<button type="button" class="grammar-practice-choice${correct ? " correct" : wrong ? " incorrect" : grammarState.practiceAnswered ? " dimmed" : ""}" data-grammar-practice-answer="${escapeText(choice)}" ${grammarState.practiceAnswered ? "disabled" : ""}>${escapeText(choice)}</button>`; }).join("")}</div>
    ${grammarState.practiceAnswered ? `<div class="grammar-practice-feedback ${grammarState.practiceSelected === item.answer ? "correct" : "incorrect"}" role="status"><span>${grammarState.practiceSelected === item.answer ? t("grammar.correct") : t("grammar.notQuite")}</span><strong>${escapeText(item.answer)}</strong><p>${escapeText(localizeGrammarPractice(item.explanation, locale))}</p><div><a class="secondary" href="${grammarRoute({ topicId: item.topicId })}">${t("grammar.reviewLesson")}</a><button type="button" class="primary" id="grammar-practice-next">${contextual && grammarState.practiceIndex === deck.length - 1 ? t("grammar.finishPractice") : t("grammar.nextQuestion")} <span aria-hidden="true">→</span></button></div></div>` : ""}</article>
  </section>`;
  bindGrammarPractice(item, deck, contextual, t);
}

function bindGrammarPractice(item, deck, contextual, t) {
  for (const button of document.querySelectorAll("[data-grammar-practice-answer]")) button.addEventListener("click", () => {
    if (grammarState.practiceAnswered) return;
    const selected = button.dataset.grammarPracticeAnswer || "";
    const correct = selected === item.answer;
    grammarState.practiceSelected = selected; grammarState.practiceAnswered = true; grammarState.practiceTotal += 1; if (correct) grammarState.practiceCorrect += 1;
    void grammarSend?.("practice.event.record", { event: practiceEvent({ domain: "GRAMMAR", activity: "MULTIPLE_CHOICE", targetKey: item.topicId, contrastKey: item.contrastKey, correct, metadata: { exercise_id: item.id } }) }).catch(() => {});
    renderGrammarContent(t);
  });
  document.getElementById("grammar-practice-next")?.addEventListener("click", () => {
    if (contextual && grammarState.practiceIndex >= deck.length - 1) grammarState.practiceComplete = true;
    else grammarState.practiceIndex = (grammarState.practiceIndex + 1) % deck.length;
    grammarState.practiceAnswered = false; grammarState.practiceSelected = ""; renderGrammarContent(t);
  });
}

function renderGrammarProduction(content, t) {
  const locale = getI18n().locale;
  const contextual = Boolean(grammarState.topicId);
  const scopedTopic = contextual ? grammarTopic(grammarState.topicId) : null;
  const deck = contextual ? grammarTransformsForTopic(grammarState.topicId, grammarWritingMistakes) : rankedGrammarTransforms(grammarWritingMistakes);
  if (contextual && grammarState.produceComplete) return renderScopedPracticeComplete(content, scopedTopic, "produce", t);
  if (!deck.length) return renderNoScopedPractice(content, scopedTopic, "produce", t);
  if (grammarState.produceIndex >= deck.length) grammarState.produceIndex = 0;
  const item = deck[grammarState.produceIndex];
  const topic = grammarTopic(item.topicId);
  const correct = grammarState.produceChecked && checkTransformationAnswer(grammarState.produceAnswer, item.answers);
  content.innerHTML = `<section class="grammar-production" aria-labelledby="grammar-production-title">
    ${contextual ? `<a class="grammar-back" href="${grammarRoute({ topicId: scopedTopic?.id })}"><svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#arrow-left"></use></svg>${t("grammar.backLesson")}</a>` : ""}
    <header class="grammar-practice-head"><div><span class="eyebrow">${contextual ? t("grammar.contextProduceEyebrow") : t("grammar.produceEyebrow")}</span><h2 id="grammar-production-title">${contextual ? t("grammar.contextProduceTitle", { topic: scopedTopic?.title || "" }) : t("grammar.produceTitle")}</h2><p>${contextual ? t("grammar.contextProduceCopy") : t("grammar.rewriteCopy")}</p></div>${contextual ? "" : `<a class="ghost" href="#/mistakes">${t("grammar.openMistakes")}</a>`}</header>
    <div class="grammar-practice-session"><span>${t("grammar.produceQuestion", { current: grammarState.produceIndex + 1, total: deck.length })}</span><span>${t("grammar.practiceScore", { correct: grammarState.produceCorrect, answered: grammarState.produceTotal })}</span></div>
    <article class="grammar-production-card"><div class="grammar-practice-context"><span>${escapeText(topic?.title || item.topicId)}</span><small>${t("grammar.rewriteTask")}</small></div><div class="grammar-production-prompt"><p>${escapeText(localizeProductionValue(item.instruction, locale))}</p><blockquote>${escapeText(item.source)}</blockquote></div><form id="grammar-production-form" class="grammar-production-form"><label for="grammar-production-answer">${t("grammar.yourRewrite")}</label><textarea id="grammar-production-answer" rows="3" autocomplete="off" spellcheck="false" ${grammarState.produceChecked ? "disabled" : ""}>${escapeText(grammarState.produceAnswer)}</textarea>${!grammarState.produceChecked ? `<button class="primary" type="submit">${t("grammar.checkRewrite")}</button>` : ""}</form>
    ${grammarState.produceChecked ? `<div class="grammar-production-feedback ${correct ? "correct" : "incorrect"}" role="status"><span>${correct ? t("grammar.correct") : t("grammar.notQuite")}</span><strong>${escapeText(item.model)}</strong><p>${escapeText(localizeProductionValue(item.explanation, locale))}</p><div><button type="button" class="secondary" id="grammar-production-try" ${correct ? "hidden" : ""}>${t("grammar.tryAgainRewrite")}</button><button type="button" class="primary" id="grammar-production-next">${contextual && grammarState.produceIndex === deck.length - 1 ? t("grammar.finishPractice") : t("grammar.nextQuestion")}</button></div></div>` : ""}</article>
  </section>`;
  bindGrammarProduction(item, deck, contextual, t);
}

function bindGrammarProduction(item, deck, contextual, t) {
  document.getElementById("grammar-production-form")?.addEventListener("submit", (event) => {
    event.preventDefault(); if (grammarState.produceChecked) return;
    const answer = document.getElementById("grammar-production-answer")?.value || ""; if (!answer.trim()) return;
    const correct = checkTransformationAnswer(answer, item.answers); grammarState.produceAnswer = answer; grammarState.produceChecked = true; grammarState.produceTotal += 1; if (correct) grammarState.produceCorrect += 1;
    void grammarSend?.("practice.event.record", { event: practiceEvent({ domain: "WRITING", activity: "GRAMMAR_TRANSFORM", targetKey: `transform:${item.id}`, correct, metadata: { drill_id: item.id } }) }).catch(() => {}); renderGrammarContent(t);
  });
  document.getElementById("grammar-production-try")?.addEventListener("click", () => { grammarState.produceAnswer = ""; grammarState.produceChecked = false; renderGrammarContent(t); });
  document.getElementById("grammar-production-next")?.addEventListener("click", () => { if (contextual && grammarState.produceIndex >= deck.length - 1) grammarState.produceComplete = true; else grammarState.produceIndex = (grammarState.produceIndex + 1) % deck.length; grammarState.produceAnswer = ""; grammarState.produceChecked = false; renderGrammarContent(t); });
}

function renderScopedPracticeComplete(content, topic, mode, t) {
  content.innerHTML = `<section class="grammar-practice-complete"><span class="eyebrow">${t("grammar.enoughEyebrow")}</span><h2>${t("grammar.practiceCompleteTitle")}</h2><p>${t("grammar.practiceCompleteCopy")}</p><a class="primary" href="${grammarRoute({ topicId: topic?.id || "" })}">${t("grammar.backLesson")}</a></section>`;
}

function renderNoScopedPractice(content, topic, mode, t) {
  const contextual = Boolean(topic);
  content.innerHTML = `<section class="grammar-empty grammar-practice-empty"><svg class="ui-icon lg" aria-hidden="true"><use href="icons.svg#grammar"></use></svg><div><strong>${contextual ? t("grammar.noContextPracticeTitle") : t("grammar.noPracticeTitle")}</strong><p>${contextual ? t("grammar.noContextPracticeCopy") : t("grammar.noPracticeCopy")}</p>${contextual ? `<a class="secondary" href="${grammarRoute({ topicId: topic.id })}">${t("grammar.backLesson")}</a>` : ""}</div></section>`;
}

function renderSearchResults(content, t) {
  const matches = filterGrammarTopics({ query: grammarState.query });
  if (!matches.length) {
    content.innerHTML = `${grammarSearchControlHTML(true, t)}<section class="grammar-empty"><svg class="ui-icon lg" aria-hidden="true"><use href="icons.svg#search"></use></svg><div><strong>${t("grammar.emptyTitle")}</strong><p>${t("grammar.emptyCopy")}</p></div></section>`;
    bindGrammarSearch(t); return;
  }
  const groups = GRAMMAR_GROUPS.map((group) => { const ids = new Set(grammarGroupTopics(group.id).map((item) => item.id)); return { group, topics: matches.filter((item) => ids.has(item.id)) }; }).filter((item) => item.topics.length);
  content.innerHTML = `${grammarSearchControlHTML(true, t)}<section class="grammar-search-results" aria-labelledby="grammar-search-title"><header class="grammar-section-heading"><div><span class="eyebrow">${t("grammar.searchResultsEyebrow")}</span><h2 id="grammar-search-title">${escapeText(t("grammar.searchResultsTitle", { count: matches.length }))}</h2><p class="muted">${t("grammar.searchResultsCopy")}</p></div></header><div class="grammar-search-groups">${groups.map(({ group, topics }) => `<section class="grammar-search-group"><header><strong>${escapeText(t(group.titleKey))}</strong><span>${escapeText(t("grammar.topicCount", { count: topics.length }))}</span></header><div class="grammar-topic-list">${topics.map((item) => topicRow(item, t)).join("")}</div></section>`).join("")}</div></section>`;
  bindGrammarSearch(t);
}

function groupForTopic(topicId) {
  const canonical = canonicalGrammarTopicId(topicId);
  return GRAMMAR_GROUPS.find((group) => group.subgroups.some((subgroup) => subgroup.topicIds.includes(canonical))) || null;
}

async function loadGrammarJourney() {
  try {
    const stored = await globalThis.chrome?.storage?.local?.get?.(GRAMMAR_JOURNEY_KEY);
    const value = stored?.[GRAMMAR_JOURNEY_KEY];
    return { lastTopicId: canonicalGrammarTopicId(value?.lastTopicId) || "" };
  } catch { return { lastTopicId: "" }; }
}

async function rememberGrammarTopic(topicId) {
  const canonical = canonicalGrammarTopicId(topicId); if (!canonical) return;
  grammarJourney = { lastTopicId: canonical };
  try { await globalThis.chrome?.storage?.local?.set?.({ [GRAMMAR_JOURNEY_KEY]: { lastTopicId: canonical, openedAt: new Date().toISOString() } }); } catch {}
}

function prefersReducedMotion() {
  return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
}

function escapeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}
