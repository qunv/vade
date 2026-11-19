/** Converts the extension's hash routes (`#/grammar?tab=practice`) to web paths. */
export function webPathFromHash(href: string): string {
  if (!href.startsWith("#/")) return href;
  return href.slice(1);
}
