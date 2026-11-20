import type { ApiClient } from "../../../core/api/client";
import { isRecord } from "../../../core/api/errors";
import { safeWebPath } from "../../../core/extension/messages";
import type { WorkerAuth } from "../auth";

/** Opens the web app signed in through a one-time handoff code, or plainly when that is not possible. */
export function createWebOpener({
  api,
  auth,
  getBaseUrl,
  tabs,
}: {
  api: ApiClient;
  auth: Pick<WorkerAuth, "status">;
  getBaseUrl: () => Promise<string>;
  tabs: Pick<typeof chrome.tabs, "create">;
}) {
  async function handoffUrl(next: string): Promise<string | null> {
    try {
      if (!(await auth.status()).authenticated) return null;
      const data = await api.request("/v1/auth/web/handoff", { method: "POST" });
      if (!isRecord(data) || typeof data.code !== "string" || typeof data.handoff_url !== "string") return null;
      const target = new URL(data.handoff_url);
      if (target.protocol !== "https:" && target.protocol !== "http:") return null;
      const base = data.handoff_url.split("#")[0];
      // The code is a bearer credential: it only ever goes into the fragment, never a log or query.
      return `${base}#code=${encodeURIComponent(data.code)}&next=${encodeURIComponent(next)}`;
    } catch {
      return null;
    }
  }

  return async function open(rawNext: unknown): Promise<{ url: string; handoff: boolean }> {
    const next = safeWebPath(rawNext);
    const handoff = await handoffUrl(next);
    const url = handoff ?? new URL(next, await getBaseUrl()).toString();
    await tabs.create({ url });
    return { url, handoff: handoff !== null };
  };
}
