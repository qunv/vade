export type PluralCategory = "zero" | "one" | "two" | "few" | "many" | "other";
export type PluralMessage = Readonly<Partial<Record<PluralCategory, string>>>;
export type Message = string | PluralMessage;

export interface LocaleCatalog {
  readonly code: string;
  readonly dir: "ltr" | "rtl";
  readonly messages: Readonly<Record<string, Message>>;
}

export type UiLocale = "en" | "vi";
export type LocalePreference = UiLocale | "system";
export type MessageParams = Readonly<Record<string, string | number>>;

export interface I18n {
  readonly locale: UiLocale;
  readonly dir: "ltr" | "rtl";
  t(key: string, params?: MessageParams): string;
  plural(key: string, count: number, params?: MessageParams): string;
  formatNumber(value: number, options?: Intl.NumberFormatOptions): string;
  formatDate(value: Date | string | number, options?: Intl.DateTimeFormatOptions): string;
}
