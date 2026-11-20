import type { ApiClient } from "../../../core/api/client";
import { isRecord } from "../../../core/api/errors";
import type { StorageArea } from "../../../core/storage-area";
import { ensureInstallationKey, INSTALLATION_ID_KEY } from "../auth";

/** Registers this browser install with the server and remembers the returned client id. */
export async function registerClient({
  api,
  local,
  version,
}: {
  api: ApiClient;
  local: StorageArea;
  version: string;
}): Promise<void> {
  const installationKey = await ensureInstallationKey(local);
  const result = await api.request("/v1/clients/register", {
    method: "POST",
    body: JSON.stringify({
      installation_key: installationKey,
      client_type: "CHROME_EXTENSION",
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      notifications_enabled: true,
      metadata: { extension_version: version },
    }),
  });
  if (isRecord(result) && typeof result.id === "string" && result.id) {
    await local.set({ [INSTALLATION_ID_KEY]: result.id });
  }
}
