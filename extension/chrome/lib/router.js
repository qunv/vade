const ROOTS = new Set(["home", "reading", "library", "review", "progress", "settings"]);
const DETAIL_TABS = new Set(["word", "learning", "practice"]);

export function parseRoute(hash = "") {
  const value = String(hash || "").replace(/^#\/?/, "").replace(/^\//, "");
  const [pathname, search = ""] = value.split("?", 2);
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] === "library" && parts[1] === "topics") {
    if (parts[2]) return { name: "topic-detail", slug: decodeURIComponent(parts[2]) };
    return { name: "topics" };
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

export function topicRoute(slug = "") {
  const normalized = String(slug || "").trim();
  return normalized ? `#/library/topics/${encodeURIComponent(normalized)}` : "#/library/topics";
}

export function safeReturnRoute(value, fallback = "#/library") {
  const route = String(value || "");
  if (!/^#\/(home|reading|library|review|progress|settings)$/.test(route)) return fallback;
  return route;
}
