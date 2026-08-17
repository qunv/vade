import { getI18n } from "./i18n.js";
import { GRAMMAR_GROUPS, GRAMMAR_TOPICS, filterGrammarTopics, grammarGroupTopics } from "./grammar-map.js";

let grammarState = { query: "", groupId: "" };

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
  if (grammarState.groupId) return renderGroupDetail(content, t);
  renderGroupIndex(content, t);
}

function renderGroupIndex(content, t) {
  content.innerHTML = `
    <section class="grammar-index" aria-labelledby="grammar-index-title">
      <header class="grammar-section-heading">
        <div><span class="eyebrow">${t("grammar.browseEyebrow")}</span><h2 id="grammar-index-title">${t("grammar.browseTitle")}</h2><p class="muted">${t("grammar.browseCopy")}</p></div>
        <span>${escapeText(t("grammar.catalogTotal", { count: GRAMMAR_TOPICS.length }))}</span>
      </header>
      <div class="grammar-group-grid" role="list">${GRAMMAR_GROUPS.map((group, index) => groupCard(group, index, t)).join("")}</div>
    </section>`;
  for (const button of document.querySelectorAll("[data-grammar-group]")) {
    button.addEventListener("click", () => {
      grammarState.groupId = button.dataset.grammarGroup || "";
      renderGrammarContent(t);
      document.getElementById("grammar-content")?.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    });
  }
}

function groupCard(group, index, t) {
  const topics = grammarGroupTopics(group.id);
  return `
    <button type="button" class="grammar-group-card" data-grammar-group="${escapeText(group.id)}" role="listitem">
      <span class="grammar-group-number" aria-hidden="true">${String(index + 1).padStart(2, "0")}</span>
      <div class="grammar-group-card-copy">
        <h3>${escapeText(t(group.titleKey))}</h3>
        <p>${escapeText(t(group.descriptionKey))}</p>
        <div class="grammar-subgroup-preview" aria-label="${escapeText(t("grammar.contains"))}">${group.subgroups.map((item) => `<span>${escapeText(t(item.titleKey))}</span>`).join("")}</div>
      </div>
      <div class="grammar-group-card-foot"><span>${escapeText(t("grammar.topicCount", { count: topics.length }))}</span><strong>${t("grammar.openGroup")} <span aria-hidden="true">→</span></strong></div>
    </button>`;
}

function renderGroupDetail(content, t) {
  const group = GRAMMAR_GROUPS.find((item) => item.id === grammarState.groupId);
  if (!group) { grammarState.groupId = ""; return renderGroupIndex(content, t); }
  const topics = grammarGroupTopics(group.id);
  content.innerHTML = `
    <section class="grammar-group-detail" aria-labelledby="grammar-group-title">
      <button id="grammar-groups-back" class="grammar-back" type="button"><span aria-hidden="true">←</span>${t("grammar.backGroups")}</button>
      <header class="grammar-detail-hero">
        <div><span class="eyebrow">${t("grammar.grammarGroup")}</span><h2 id="grammar-group-title">${escapeText(t(group.titleKey))}</h2><p>${escapeText(t(group.descriptionKey))}</p></div>
        <span class="grammar-detail-count"><strong>${topics.length}</strong>${t("grammar.topics")}</span>
      </header>
      <div class="grammar-subgroup-list">${group.subgroups.map((subgroup) => subgroupDisclosure(group, subgroup, t)).join("")}</div>
    </section>`;
  document.getElementById("grammar-groups-back")?.addEventListener("click", () => { grammarState.groupId = ""; renderGrammarContent(t); });
}

function subgroupDisclosure(group, subgroup, t) {
  const topics = grammarGroupTopics(group.id, subgroup.id);
  return `
    <details class="grammar-subgroup">
      <summary><div><strong>${escapeText(t(subgroup.titleKey))}</strong><span>${escapeText(t("grammar.topicCount", { count: topics.length }))}</span></div><svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#chevron-down"></use></svg></summary>
      <div class="grammar-topic-list" role="list">${topics.map(topicRow).join("")}</div>
    </details>`;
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
      <div class="grammar-search-groups">${groups.map(({ group, topics }) => `<section class="grammar-search-group"><header><strong>${escapeText(t(group.titleKey))}</strong><span>${escapeText(t("grammar.topicCount", { count: topics.length }))}</span></header><div class="grammar-topic-list" role="list">${topics.map(topicRow).join("")}</div></section>`).join("")}</div>
    </section>`;
}

function topicRow(item) {
  return `<article class="grammar-topic" role="listitem"><div class="grammar-topic-copy"><strong>${escapeText(item.title)}</strong><p>${escapeText(item.summary)}</p>${item.pattern ? `<code>${escapeText(item.pattern)}</code>` : ""}</div></article>`;
}

function syncSearchClear() { const clear = document.getElementById("grammar-search-clear"); if (clear) clear.hidden = !grammarState.query; }
function prefersReducedMotion() { return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true; }
function escapeText(value) { return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char])); }
