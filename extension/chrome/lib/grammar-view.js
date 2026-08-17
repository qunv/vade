import { getI18n } from "./i18n.js";
import { GRAMMAR_LEVELS, GRAMMAR_SECTIONS, filterGrammarTopics, grammarCatalogStats, groupedGrammarTopics } from "./grammar-map.js";

let grammarState = { query: "", level: "all", sectionId: "all" };

export function renderGrammarView({ view }) {
  const t = (key, params = {}) => getI18n().t(key, params);
  const stats = grammarCatalogStats();
  const maxLevelCount = Math.max(...Object.values(stats.byLevel), 1);

  view.innerHTML = `
    <main class="grammar-page">
      <header class="page-head grammar-page-head">
        <div>
          <span class="eyebrow">${t("grammar.eyebrow")}</span>
          <h1>${t("grammar.title")}</h1>
          <p class="muted">${t("grammar.description")}</p>
        </div>
        <span class="grammar-path-badge" aria-label="${escapeText(t("grammar.pathA11y"))}">A1 <span aria-hidden="true">→</span> C2</span>
      </header>

      <section class="grammar-overview" aria-labelledby="grammar-overview-title">
        <div class="grammar-stat-grid" role="list" aria-label="${escapeText(t("grammar.statsA11y"))}">
          ${statCard(stats.topics, t("grammar.statTopics"), t("grammar.statTopicsCopy"), "library")}
          ${statCard(stats.sections, t("grammar.statGroups"), t("grammar.statGroupsCopy"), "grammar")}
          ${statCard(stats.levels, t("grammar.statLevels"), t("grammar.statLevelsCopy"), "progress")}
        </div>
        <section class="card grammar-level-card">
          <div class="grammar-section-head"><div><span class="eyebrow">${t("grammar.coverageEyebrow")}</span><h2 id="grammar-overview-title">${t("grammar.coverageTitle")}</h2></div><p class="muted">${t("grammar.coverageCopy")}</p></div>
          <div class="grammar-level-bars" role="list" aria-label="${escapeText(t("grammar.levelDistributionA11y"))}">
            ${GRAMMAR_LEVELS.map((level) => levelBar(level, stats.byLevel[level], maxLevelCount, t)).join("")}
          </div>
          <p class="grammar-catalog-note"><svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#info"></use></svg><span>${t("grammar.noFakeProgress")}</span></p>
        </section>
      </section>

      <section class="grammar-explorer" aria-labelledby="grammar-explorer-title">
        <div class="grammar-explorer-head"><div><span class="eyebrow">${t("grammar.exploreEyebrow")}</span><h2 id="grammar-explorer-title">${t("grammar.exploreTitle")}</h2><p class="muted">${t("grammar.exploreCopy")}</p></div></div>
        <div class="grammar-controls" role="search" aria-label="${escapeText(t("grammar.controlsA11y"))}">
          <label class="grammar-search-field"><span class="sr-only">${t("grammar.searchA11y")}</span><svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#search"></use></svg><input id="grammar-search" type="search" value="${escapeText(grammarState.query)}" placeholder="${escapeText(t("grammar.searchPlaceholder"))}" autocomplete="off" spellcheck="false"></label>
          <label class="grammar-section-filter"><span>${t("grammar.groupLabel")}</span><select id="grammar-section" class="select-control" aria-label="${escapeText(t("grammar.groupA11y"))}"><option value="all">${t("grammar.allGroups")}</option>${GRAMMAR_SECTIONS.map((item) => `<option value="${escapeText(item.id)}"${grammarState.sectionId === item.id ? " selected" : ""}>${escapeText(item.title)}</option>`).join("")}</select></label>
        </div>
        <div class="grammar-level-filters" aria-label="${escapeText(t("grammar.levelFilterA11y"))}">
          ${["all", ...GRAMMAR_LEVELS].map((level) => `<button type="button" class="grammar-level-filter${grammarState.level === level ? " active" : ""}" data-grammar-level="${level}" aria-pressed="${grammarState.level === level}">${level === "all" ? t("grammar.allLevels") : level}</button>`).join("")}
          <button id="grammar-clear" type="button" class="grammar-clear ghost"${filtersActive() ? "" : " hidden"}>${t("grammar.clearFilters")}</button>
        </div>
        <div id="grammar-result-summary" class="grammar-result-summary" role="status" aria-live="polite"></div>
        <div id="grammar-catalog" class="grammar-catalog"></div>
      </section>
    </main>`;

  const search = document.getElementById("grammar-search");
  search?.addEventListener("input", () => {
    grammarState.query = search.value;
    renderCatalog(t);
  });
  document.getElementById("grammar-section")?.addEventListener("change", (event) => {
    grammarState.sectionId = event.currentTarget.value;
    renderCatalog(t);
  });
  for (const button of document.querySelectorAll("[data-grammar-level]")) {
    button.addEventListener("click", () => {
      grammarState.level = button.dataset.grammarLevel || "all";
      syncLevelButtons();
      renderCatalog(t);
    });
  }
  document.getElementById("grammar-clear")?.addEventListener("click", () => {
    grammarState = { query: "", level: "all", sectionId: "all" };
    if (search) search.value = "";
    const sectionSelect = document.getElementById("grammar-section");
    if (sectionSelect) sectionSelect.value = "all";
    syncLevelButtons();
    renderCatalog(t);
    search?.focus();
  });

  renderCatalog(t);
}

function renderCatalog(t) {
  const catalog = document.getElementById("grammar-catalog");
  const summary = document.getElementById("grammar-result-summary");
  if (!catalog || !summary) return;
  const matches = filterGrammarTopics(grammarState);
  const groups = groupedGrammarTopics(matches);
  summary.innerHTML = `<strong>${escapeText(t("grammar.showing", { shown: matches.length, total: grammarCatalogStats().topics }))}</strong><span>${filtersActive() ? escapeText(t("grammar.filteredHint")) : escapeText(t("grammar.fullMapHint"))}</span>`;

  if (!matches.length) {
    catalog.innerHTML = `<section class="card grammar-empty"><svg class="ui-icon lg" aria-hidden="true"><use href="icons.svg#search"></use></svg><div><strong>${t("grammar.emptyTitle")}</strong><p>${t("grammar.emptyCopy")}</p></div><button id="grammar-empty-clear" class="secondary" type="button">${t("grammar.clearFilters")}</button></section>`;
    document.getElementById("grammar-empty-clear")?.addEventListener("click", () => document.getElementById("grammar-clear")?.click());
    syncClearButton();
    return;
  }

  catalog.innerHTML = groups.map((group, groupIndex) => `
    <section class="card grammar-group" aria-labelledby="grammar-group-${escapeText(group.id)}">
      <header class="grammar-group-head">
        <span class="grammar-group-index" aria-hidden="true">${String(groupIndex + 1).padStart(2, "0")}</span>
        <div><h3 id="grammar-group-${escapeText(group.id)}">${escapeText(group.title)}</h3><p>${escapeText(t(group.descriptionKey))}</p></div>
        <span class="grammar-group-count">${escapeText(t("grammar.topicCount", { count: group.topics.length }))}</span>
      </header>
      <div class="grammar-topic-list" role="list">
        ${group.topics.map((item) => topicRow(item)).join("")}
      </div>
    </section>`).join("");
  syncClearButton();
}

function topicRow(item) {
  return `<article class="grammar-topic" role="listitem">
    <span class="grammar-level grammar-level-${escapeText(item.level.toLowerCase())}">${escapeText(item.level)}</span>
    <div class="grammar-topic-copy"><strong>${escapeText(item.title)}</strong><p>${escapeText(item.summary)}</p>${item.pattern ? `<code>${escapeText(item.pattern)}</code>` : ""}</div>
  </article>`;
}

function statCard(value, label, copy, icon) {
  return `<article class="card grammar-stat" role="listitem"><span class="grammar-stat-icon" aria-hidden="true"><svg class="ui-icon"><use href="icons.svg#${icon}"></use></svg></span><div><strong>${escapeText(value)}</strong><span>${escapeText(label)}</span><small>${escapeText(copy)}</small></div></article>`;
}

function levelBar(level, count, max, t) {
  const width = Math.max(8, Math.round((count / max) * 100));
  return `<div class="grammar-level-bar" role="listitem"><span class="grammar-level grammar-level-${level.toLowerCase()}">${level}</span><div class="grammar-level-track" aria-hidden="true"><span style="width:${width}%"></span></div><strong>${escapeText(t("grammar.levelTopics", { count }))}</strong></div>`;
}

function syncLevelButtons() {
  for (const button of document.querySelectorAll("[data-grammar-level]")) {
    const active = button.dataset.grammarLevel === grammarState.level;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }
}

function syncClearButton() {
  const clear = document.getElementById("grammar-clear");
  if (clear) clear.hidden = !filtersActive();
}

function filtersActive() {
  return Boolean(grammarState.query.trim() || grammarState.level !== "all" || grammarState.sectionId !== "all");
}

function escapeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}
