import { getI18n } from "./i18n.js";
import { GRAMMAR_GROUPS, GRAMMAR_TOPICS, filterGrammarTopics, grammarGroupTopics } from "./grammar-map.js";
import { grammarGroupGuide, grammarLesson, localizeGrammarValue } from "./grammar-lessons.js";

let grammarState = { query: "", groupId: "", topicId: "" };

export function renderGrammarView({ view }) {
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
      <label class="grammar-search-field">
        <span class="sr-only">${t("grammar.searchA11y")}</span>
        <svg class="ui-icon" aria-hidden="true"><use href="icons.svg#search"></use></svg>
        <input id="grammar-search" type="search" value="${escapeText(grammarState.query)}" placeholder="${escapeText(t("grammar.searchPlaceholder"))}" autocomplete="off" spellcheck="false">
        <button id="grammar-search-clear" type="button" class="grammar-search-clear"${grammarState.query ? "" : " hidden"}>${t("grammar.clear")}</button>
      </label>
      <div id="grammar-content"></div>
    </main>`;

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
  const deepLesson = grammarLesson(item.id);
  const mental = deepLesson ? localizeGrammarValue(deepLesson.mentalModel, locale) : item.summary;
  const formula = deepLesson?.forms?.[0]?.formula || item.pattern || "";
  return `<button type="button" class="grammar-topic" data-grammar-topic="${escapeText(item.id)}">
    <div class="grammar-topic-copy"><strong>${escapeText(item.title)}</strong><p>${escapeText(mental)}</p>${formula ? `<code>${escapeText(formula)}</code>` : ""}</div>
    <span class="grammar-topic-action">${deepLesson ? t("grammar.openLesson") : t("grammar.openReference")}<svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#chevron-right"></use></svg></span>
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
  const deepLesson = grammarLesson(topic.id);
  const locale = getI18n().locale;
  const mental = deepLesson ? localizeGrammarValue(deepLesson.mentalModel, locale) : topic.summary;

  content.innerHTML = `
    <article class="grammar-lesson" aria-labelledby="grammar-lesson-title">
      <button id="grammar-lesson-back" class="grammar-back" type="button"><svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#arrow-left"></use></svg>${group ? escapeText(t(group.titleKey)) : t("grammar.backGroups")}</button>
      <header class="grammar-lesson-hero">
        <span class="eyebrow">${deepLesson ? t("grammar.lessonEyebrow") : t("grammar.referenceEyebrow")}</span>
        <h2 id="grammar-lesson-title">${escapeText(topic.title)}</h2>
        <p>${escapeText(mental)}</p>
        ${deepLesson?.forms?.[0]?.formula ? `<div class="grammar-hero-formula"><span>${t("grammar.corePattern")}</span><code>${escapeText(deepLesson.forms[0].formula)}</code></div>` : topic.pattern ? `<div class="grammar-hero-formula"><span>${t("grammar.pattern")}</span><code>${escapeText(topic.pattern)}</code></div>` : ""}
      </header>
      ${deepLesson ? lessonBodyHTML(deepLesson, t) : referenceBodyHTML(topic, t)}
    </article>`;

  document.getElementById("grammar-lesson-back")?.addEventListener("click", () => {
    grammarState.topicId = "";
    renderGrammarContent(t);
  });
}

function lessonBodyHTML(item, t) {
  const locale = getI18n().locale;
  return `<div class="grammar-lesson-body">
    ${item.forms.length ? lessonSection(t("grammar.form"), t("grammar.formCopy"), `<div class="grammar-form-grid">${item.forms.map((entry) => `<article class="grammar-form-card"><span>${escapeText(localizeGrammarValue(entry.label, locale))}</span><code>${escapeText(entry.formula)}</code><p>${escapeText(entry.example)}</p>${entry.note ? `<small>${escapeText(localizeGrammarValue(entry.note, locale))}</small>` : ""}</article>`).join("")}</div>`, "grammar-form-section") : ""}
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

function referenceBodyHTML(topic, t) {
  return `<section class="grammar-reference-card"><span class="eyebrow">${t("grammar.referenceOverview")}</span><h3>${t("grammar.whatItDoes")}</h3><p>${escapeText(topic.summary)}</p>${topic.pattern ? `<code>${escapeText(topic.pattern)}</code>` : ""}<small>${t("grammar.referenceExpansionNote")}</small></section>`;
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
