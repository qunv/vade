const ROOTS = new Set(["home", "reading", "grammar", "ipa", "library", "review", "progress", "mistakes", "settings"]);
const DETAIL_TABS = new Set(["word", "learning", "practice"]);
const GRAMMAR_TABS = new Set(["learn", "practice", "produce"]);
const IPA_TABS = new Set(["explore", "practice", "listening", "speaking"]);
const LIBRARY_FILTERS = new Set(["all", "favorites", "new", "due", "learning", "difficult", "mature", "archived"]);
const LIBRARY_SORTS = new Set(["recent", "alpha", "due"]);

export function parseRoute(hash = "") {
  const value = String(hash || "").replace(/^#\/?/, "").replace(/^\//, "");
  const [pathname, search = ""] = value.split("?", 2);
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] === "library" && parts[1] === "topics") return { name: "reading" };
  if (parts[0] === "grammar") {
    const tab = new URLSearchParams(search).get("tab") || "";
    const route = { name: "grammar" };
    if (parts[1] === "group" && parts[2]) route.groupId = decodeURIComponent(parts[2]);
    else if (parts[1]) route.topicId = decodeURIComponent(parts[1]);
    if (tab && GRAMMAR_TABS.has(tab)) route.tab = tab;
    return route;
  }
  if (parts[0] === "ipa") {
    const tab = new URLSearchParams(search).get("tab") || "";
    return tab && IPA_TABS.has(tab) ? { name: "ipa", tab } : { name: "ipa" };
  }
  if (parts[0] === "library" && parts[1]) {
    const tab = new URLSearchParams(search).get("tab") || "word";
    return { name: "detail", id: parts[1], tab: DETAIL_TABS.has(tab) ? tab : "word" };
  }
  if (parts[0] === "library") {
    const params = new URLSearchParams(search);
    const query = params.get("q") || "";
    const filter = params.get("state") || "all";
    const sort = params.get("sort") || "recent";
    const route = { name: "library" };
    if (query) route.query = query;
    if (LIBRARY_FILTERS.has(filter) && filter !== "all") route.filter = filter;
    if (LIBRARY_SORTS.has(sort) && sort !== "recent") route.sort = sort;
    return route;
  }
  if (ROOTS.has(parts[0])) return { name: parts[0] };
  return { name: "home" };
}


export function grammarRoute({ topicId = "", groupId = "", tab = "" } = {}) {
  let route = "#/grammar";
  if (groupId) route += `/group/${encodeURIComponent(groupId)}`;
  else if (topicId) route += `/${encodeURIComponent(topicId)}`;
  if (tab && GRAMMAR_TABS.has(tab)) route += `?tab=${tab}`;
  return route;
}

export function detailRoute(id, tab = "word") {
  const safeTab = DETAIL_TABS.has(tab) ? tab : "word";
  return `#/library/${encodeURIComponent(id)}?tab=${safeTab}`;
}

export function libraryRoute({ query = "", filter = "all", sort = "recent" } = {}) {
  const params = new URLSearchParams();
  const normalizedFilter = LIBRARY_FILTERS.has(filter) ? filter : "all";
  const normalizedSort = LIBRARY_SORTS.has(sort) ? sort : "recent";
  if (String(query || "")) params.set("q", String(query));
  if (normalizedFilter !== "all") params.set("state", normalizedFilter);
  if (normalizedSort !== "recent") params.set("sort", normalizedSort);
  const search = params.toString();
  return `#/library${search ? `?${search}` : ""}`;
}

export function safeReturnRoute(value, fallback = "#/library") {
  const route = String(value || "");
  if (/^#\/grammar(?:\/group\/[^/?#]+|\/[^/?#]+)?(?:\?tab=(learn|practice|produce))?$/.test(route) || /^#\/ipa\?tab=(explore|practice|listening|speaking)$/.test(route)) return route;
  if (route.startsWith("#/library")) {
    const parsed = parseRoute(route);
    if (parsed.name === "library") return libraryRoute(parsed);
  }
  if (!/^#\/(home|reading|grammar|ipa|library|review|progress|mistakes|settings)$/.test(route)) return fallback;
  return route;
}
