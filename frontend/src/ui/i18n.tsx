import { createContext, use, useEffect, useMemo, type ReactNode } from "react";
import { createI18n, resolveLocale } from "../core/i18n/i18n";
import type { I18n } from "../core/i18n/types";
import { usePlatform } from "./PlatformContext";
import { useSettings } from "./settings";

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const { browserLocales } = usePlatform();
  const [{ uiLocale }] = useSettings();
  const i18n = useMemo(() => createI18n(resolveLocale(uiLocale, browserLocales)), [uiLocale, browserLocales]);
  useEffect(() => {
    const root = document.documentElement;
    root.lang = i18n.locale;
    root.dir = i18n.dir;
  }, [i18n]);
  return <I18nContext value={i18n}>{children}</I18nContext>;
}

export function useI18n(): I18n {
  const i18n = use(I18nContext);
  if (!i18n) throw new Error("useI18n must be used inside <I18nProvider>");
  return i18n;
}
