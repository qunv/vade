const ROOTS = new Set(["home", "reading", "grammar", "ipa", "library", "review", "progress", "mistakes", "settings"]);
const DETAIL_TABS = new Set(["word", "learning", "practice"]);
const GRAMMAR_TABS = new Set(["learn", "practice", "produce"]);
const IPA_TABS = new Set(["explore", "practice", "listening", "speaking"]);

export function parseRoute(hash = "") {
  const value = String(hash || "").replace(/^#\/?/, "").replace(/^\//, "");
  const [pathname, search = ""] = value.split("?", 2);
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] === "library" && parts[1] === "topics") return { name: "reading" };
  if (parts[0] === "grammar") {
    const tab = new URLSearchParams(search).get("tab") || "";
    return tab && GRAMMAR_TABS.has(tab) ? { name: "grammar", tab } : { name: "grammar" };
  }
  if (parts[0] === "ipa") {
    const tab = new URLSearchParams(search).get("tab") || "";
    return tab && IPA_TABS.has(tab) ? { name: "ipa", tab } : { name: "ipa" };
  }
  if (parts[0] === "library" && parts[1]) {
    const tab = new URLSearchParams(search).get("tab") || "word";
    return { name: "detail", id: parts[1], tab: DETAIL_TABS.has(tab) ? tab : "word" };
  }
  if (ROOTS.has(parts[0])) return { name: parts[0] };
  return { name: "home" };
}

export function detailRoute(id, tab = "word") {
  const safeTab = DETAIL_TABS.has(tab) ? tab : "word";
  return `#/library/${encodeURIComponent(id)}?tab=${safeTab}`;
}


export function safeReturnRoute(value, fallback = "#/library") {
  const route = String(value || "");
  if (/^#\/grammar\?tab=(learn|practice|produce)$/.test(route) || /^#\/ipa\?tab=(explore|practice|listening|speaking)$/.test(route)) return route;
  if (!/^#\/(home|reading|grammar|ipa|library|review|progress|mistakes|settings)$/.test(route)) return fallback;
  return route;
}
