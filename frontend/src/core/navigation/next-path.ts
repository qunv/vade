/** Top-level app sections a post-sign-in redirect may return to. */
export const APP_SECTIONS = Object.freeze([
  "home",
  "reading",
  "grammar",
  "ipa",
  "library",
  "progress",
  "mistakes",
  "settings",
  "review",
  "play",
] as const);
export type AppSection = (typeof APP_SECTIONS)[number];
export const DEFAULT_APP_PATH = "/home";

/**
 * Returns `value` only when it is an in-app path (e.g. `/library/abc?tab=word`)
 * under a known section; anything else, including absolute or protocol-relative
 * URLs, becomes the fallback. Used for `next` after sign-in, handoff and SSO.
 */
export function safeNextPath(value: unknown, fallback: string = DEFAULT_APP_PATH): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return fallback;
  }
  let url: URL;
  try {
    url = new URL(value, "https://vade.invalid");
  } catch {
    return fallback;
  }
  if (url.origin !== "https://vade.invalid") return fallback;
  const section = url.pathname.split("/")[1] ?? "";
  if (!(APP_SECTIONS as readonly string[]).includes(section)) return fallback;
  return url.pathname + url.search;
}
