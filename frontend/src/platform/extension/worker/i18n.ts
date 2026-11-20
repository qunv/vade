import { createI18n, resolveLocale } from "../../../core/i18n/i18n";
import type { I18n } from "../../../core/i18n/types";
import type { ExtensionSettings } from "../../../core/extension/settings";

/** Notification and context-menu copy follows the saved UI language, else the browser languages. */
export function createI18nProvider(
  getSettings: () => Promise<ExtensionSettings>,
  languages: () => readonly string[] = () => navigator.languages,
): () => Promise<I18n> {
  return async () => createI18n(resolveLocale((await getSettings()).uiLocale, languages()));
}
