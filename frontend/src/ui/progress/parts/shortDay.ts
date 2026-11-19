import type { I18n } from "../../../core/i18n/types";

/** Short weekday for a server `YYYY-MM-DD` date; falls back to the raw value when unparsable. */
export function shortDay(i18n: Pick<I18n, "formatDate">, value: string): string {
  const date = new Date(`${value}T00:00:00`);
  return Number.isFinite(date.getTime()) ? i18n.formatDate(date, { weekday: "short" }) : value;
}
