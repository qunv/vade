const ROOTS = new Set(["home", "library", "review", "progress", "settings"]);

export function parseRoute(hash = "") {
  const value = String(hash || "").replace(/^#\/?/, "").replace(/^\//, "");
  const parts = value.split("/").filter(Boolean);
  if (parts[0] === "library" && parts[1]) return { name: "detail", id: parts[1] };
  if (ROOTS.has(parts[0])) return { name: parts[0] };
  return { name: "home" };
}

export function safeReturnRoute(value, fallback = "#/library") {
  const route = String(value || "");
  if (!/^#\/(home|library|review|progress|settings)$/.test(route)) return fallback;
  return route;
}
