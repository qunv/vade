import type { I18n } from "../core/i18n/types";
import type { Text } from "../core/today/today-model";

/** Renders a core `Text` (key + params, optionally plural) in the active language. */
export function renderText(i18n: I18n, text: Text, extra: Readonly<Record<string, string | number>> = {}): string {
  const params = { ...text.params, ...extra };
  return text.count === undefined ? i18n.t(text.key, params) : i18n.plural(text.key, text.count, params);
}
