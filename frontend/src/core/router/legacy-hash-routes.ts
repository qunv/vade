export interface AppRoute {
  name: string;
  groupId?: string;
  topicId?: string;
  tab?: string;
  id?: string;
  query?: string;
  filter?: string;
  sort?: string;
}

export interface GrammarRouteInput {
  readonly topicId?: string;
  readonly groupId?: string;
  readonly tab?: string;
}

export interface LibraryRouteInput {
  readonly query?: string;
  readonly filter?: string;
  readonly sort?: string;
}

const ROOTS = new Set(["home", "reading", "grammar", "ipa", "library", "review", "progress", "mistakes", "settings"]);
const DETAIL_TABS = new Set(["word", "learning", "practice"]);
const GRAMMAR_TABS = new Set(["learn", "practice", "produce"]);
const IPA_TABS = new Set(["explore", "practice", "listening", "speaking"]);
const LIBRARY_FILTERS = new Set(["all", "favorites", "new", "due", "learning", "difficult", "mature", "archived"]);
const LIBRARY_SORTS = new Set(["recent", "alpha", "due"]);

export function parseRoute(hash = ""): AppRoute {
  const value = String(hash || "")
    .replace(/^#\/?/, "")
    .replace(/^\//, "");
  const [pathname = "", search = ""] = value.split("?", 2);
  const parts = pathname.split("/").filter(Boolean);
  const [root, second, third] = parts;
  if (root === "library" && second === "topics") return { name: "reading" };
  if (root === "grammar") {
    const tab = new URLSearchParams(search).get("tab") || "";
    const route: AppRoute = { name: "grammar" };
    if (second === "group" && third) route.groupId = decodeURIComponent(third);
    else if (second) route.topicId = decodeURIComponent(second);
    if (tab && GRAMMAR_TABS.has(tab)) route.tab = tab;
    return route;
  }
  if (root === "ipa") {
    const tab = new URLSearchParams(search).get("tab") || "";
    return tab && IPA_TABS.has(tab) ? { name: "ipa", tab } : { name: "ipa" };
  }
  if (root === "library" && second) {
    const tab = new URLSearchParams(search).get("tab") || "word";
    return { name: "detail", id: second, tab: DETAIL_TABS.has(tab) ? tab : "word" };
  }
  if (root === "library") {
    const params = new URLSearchParams(search);
    const query = params.get("q") || "";
    const filter = params.get("state") || "all";
    const sort = params.get("sort") || "recent";
    const route: AppRoute = { name: "library" };
    if (query) route.query = query;
    if (LIBRARY_FILTERS.has(filter) && filter !== "all") route.filter = filter;
    if (LIBRARY_SORTS.has(sort) && sort !== "recent") route.sort = sort;
    return route;
  }
  if (root !== undefined && ROOTS.has(root)) return { name: root };
  return { name: "home" };
}

export function grammarRoute({ topicId = "", groupId = "", tab = "" }: GrammarRouteInput = {}): string {
  let route = "#/grammar";
  if (groupId) route += `/group/${encodeURIComponent(groupId)}`;
  else if (topicId) route += `/${encodeURIComponent(topicId)}`;
  if (tab && GRAMMAR_TABS.has(tab)) route += `?tab=${tab}`;
  return route;
}

export function detailRoute(id: string, tab = "word"): string {
  const safeTab = DETAIL_TABS.has(tab) ? tab : "word";
  return `#/library/${encodeURIComponent(id)}?tab=${safeTab}`;
}

export function libraryRoute({ query = "", filter = "all", sort = "recent" }: LibraryRouteInput = {}): string {
  const params = new URLSearchParams();
  const normalizedFilter = LIBRARY_FILTERS.has(filter) ? filter : "all";
  const normalizedSort = LIBRARY_SORTS.has(sort) ? sort : "recent";
  if (String(query || "")) params.set("q", String(query));
  if (normalizedFilter !== "all") params.set("state", normalizedFilter);
  if (normalizedSort !== "recent") params.set("sort", normalizedSort);
  const search = params.toString();
  return `#/library${search ? `?${search}` : ""}`;
}

export function safeReturnRoute(value: unknown, fallback = "#/library"): string {
  const route = String(value || "");
  if (
    /^#\/grammar(?:\/group\/[^/?#]+|\/[^/?#]+)?(?:\?tab=(learn|practice|produce))?$/.test(route) ||
    /^#\/ipa\?tab=(explore|practice|listening|speaking)$/.test(route)
  )
    return route;
  if (route.startsWith("#/library")) {
    const parsed = parseRoute(route);
    if (parsed.name === "library") return libraryRoute(parsed);
  }
  if (!/^#\/(home|reading|grammar|ipa|library|review|progress|mistakes|settings)$/.test(route)) return fallback;
  return route;
}
