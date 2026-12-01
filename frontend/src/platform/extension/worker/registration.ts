import type { ApiClient } from "../../../core/api/client";
import { isRecord } from "../../../core/api/errors";
import type { StorageArea } from "../../../core/storage-area";
import { ensureInstallationKey, INSTALLATION_ID_KEY, sameAccount, type ExtensionAccount } from "../auth";

const INSTALLATION_OWNER_KEY = "installationOwner";

export async function installationIdFor(local: StorageArea, account: ExtensionAccount): Promise<string | null> {
  const stored = await local.get([INSTALLATION_ID_KEY, INSTALLATION_OWNER_KEY]);
  const id = stored[INSTALLATION_ID_KEY];
  return sameAccount(account, stored[INSTALLATION_OWNER_KEY]) && typeof id === "string" && id ? id : null;
}

/** Registers this browser install with the server and remembers the returned client id. */
export async function registerClient({
  api,
  local,
  version,
  account,
}: {
  api: ApiClient;
  local: StorageArea;
  version: string;
  account: ExtensionAccount;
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
    await local.set({
      [INSTALLATION_ID_KEY]: result.id,
      [INSTALLATION_OWNER_KEY]: { baseUrl: account.baseUrl, userId: account.userId },
    });
  }
}
