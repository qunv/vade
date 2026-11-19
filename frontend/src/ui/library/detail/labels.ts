import type { I18n } from "../../../core/i18n/types";

/** Status copy for enrichment/card states (`READY`, `FAILED_X`, ...), as the extension's statusLabel. */
export function statusLabel(i18n: I18n, status: string | undefined | null): string {
  const raw = String(status || "PENDING").toLowerCase();
  const directKey = `status.${raw.replaceAll("_", "-")}`;
  const direct = i18n.t(directKey);
  if (direct !== directKey) return direct;
  if (raw.startsWith("failed")) return i18n.t("status.failed");
  if (raw.startsWith("pending")) return i18n.t("status.pending");
  return raw.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
