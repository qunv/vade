import { getI18n } from "./i18n.js";
import { GRAMMAR_TOPICS } from "./grammar-map.js";
import { ipaSound } from "./ipa-map.js";
import { mistakePriority } from "./learning-signals.js";
import { listeningTargetLabel } from "./listening-lab.js";
import { productionTargetLabel } from "./production-practice.js";
import { speakingTargetLabel } from "./speaking-practice.js";

const DOMAIN_ORDER = ["GRAMMAR", "PRONUNCIATION", "LISTENING", "VOCABULARY", "WRITING", "SPEAKING"];

export async function renderMistakeBankView({ view, send }) {
  const t = (key, params = {}) => getI18n().t(key, params);
  const response = await send("practice.mistakes", { query: { limit: 50 } }).catch(() => ({ items: [] }));
  const items = Array.isArray(response?.items) ? response.items : [];
  view.innerHTML = `
    <main class="mistake-page">
      <header class="page-head mistake-page-head"><div><span class="eyebrow">${t("mistakes.eyebrow")}</span><h1>${t("mistakes.title")}</h1><p class="muted">${t("mistakes.description")}</p></div></header>
      ${items.length ? mistakeContent(items, t) : emptyState(t)}
    </main>`;
}

function mistakeContent(items, t) {
  const sorted = [...items].sort((a, b) => mistakePriority(b) - mistakePriority(a));
  const groups = DOMAIN_ORDER.map((domain) => ({ domain, items: sorted.filter((item) => item.domain === domain) })).filter((group) => group.items.length);
  return `
    <section class="mistake-principle"><svg class="ui-icon sm" aria-hidden="true"><use href="icons.svg#info"></use></svg><div><strong>${t("mistakes.principleTitle")}</strong><span>${t("mistakes.principleCopy")}</span></div></section>
    <div class="mistake-groups">${groups.map((group) => `<section class="mistake-group"><header><div><span class="eyebrow">${domainLabel(group.domain, t)}</span><h2>${t("mistakes.groupTitle", { count: group.items.length })}</h2></div><a class="ghost" href="${practiceRoute(group.items[0] || group.domain)}">${t("mistakes.practiceDomain")}</a></header><div class="mistake-list">${group.items.map((item) => mistakeCard(item, t)).join("")}</div></section>`).join("")}</div>`;
}

function mistakeCard(item, t) {
  const label = mistakeTargetLabel(item);
  const contrast = contrastLabel(item);
  const accuracy = Math.round(Number(item.accuracy || 0) * 100);
  return `<article class="mistake-card">
    <div class="mistake-card-main"><strong>${escapeText(label)}</strong>${contrast ? `<span>${escapeText(t("mistakes.confusedWith", { contrast }))}</span>` : ""}</div>
    <div class="mistake-card-stats"><span><strong>${Number(item.mistakes || 0)}</strong><small>${t("mistakes.misses")}</small></span><span><strong>${accuracy}%</strong><small>${t("mistakes.accuracy")}</small></span></div>
    <a class="secondary" href="${practiceRoute(item)}">${t("mistakes.practiceAgain")}</a>
  </article>`;
}

function emptyState(t) {
  return `<section class="card mistake-empty"><div class="empty-icon"><svg class="ui-icon" aria-hidden="true"><use href="icons.svg#check"></use></svg></div><strong>${t("mistakes.emptyTitle")}</strong><p>${t("mistakes.emptyCopy")}</p><div class="mistake-empty-actions"><a class="primary" href="#/grammar">${t("mistakes.practiceGrammar")}</a><a class="secondary" href="#/ipa">${t("mistakes.practiceIPA")}</a></div></section>`;
}

export function mistakeTargetLabel(item) {
  if (item?.domain === "GRAMMAR") return GRAMMAR_TOPICS.find((topic) => topic.id === item.target_key)?.title || item.target_key;
  if (item?.domain === "PRONUNCIATION") {
    const sound = ipaSound(item.target_key);
    return sound ? `${sound.symbol} · ${sound.examples[0]?.word || ""}` : item.target_key;
  }
  if (item?.domain === "LISTENING") return listeningTargetLabel(item.target_key);
  if (item?.domain === "VOCABULARY" || item?.domain === "WRITING") return productionTargetLabel(item.target_key);
  if (item?.domain === "SPEAKING") return speakingTargetLabel(item.target_key);
  return String(item?.target_key || "");
}

function contrastLabel(item) {
  if (!item?.contrast_key) return "";
  if (item.domain === "GRAMMAR") return GRAMMAR_TOPICS.find((topic) => topic.id === item.contrast_key)?.title || item.contrast_key;
  if (item.domain === "PRONUNCIATION") return ipaSound(item.contrast_key)?.symbol || item.contrast_key;
  return item.contrast_key;
}

function practiceRoute(value) {
  const domain = typeof value === "string" ? value : value?.domain;
  const target = typeof value === "string" ? "" : String(value?.target_key || "");
  if (domain === "GRAMMAR") return "#/grammar?tab=practice";
  if (domain === "WRITING" && target.startsWith("transform:")) return "#/grammar?tab=produce";
  if (domain === "PRONUNCIATION") return "#/ipa?tab=practice";
  if (domain === "LISTENING") return "#/ipa?tab=listening";
  if (domain === "SPEAKING") return "#/ipa?tab=speaking";
  return "#/library";
}

function domainLabel(domain, t) {
  return t(`mistakes.domain.${String(domain || "").toLowerCase()}`);
}

function escapeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}
