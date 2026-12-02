import { createApiClient, type ApiClient } from "../../../core/api/client";
import { ApiError } from "../../../core/api/errors";
import type { FetchLike } from "../../../core/api/http";
import { sameAccount, type ExtensionAccount, type WorkerAuth } from "../auth";

export function createWorkerApi({
  auth,
  fetchImpl,
}: {
  auth: WorkerAuth;
  fetchImpl?: FetchLike;
}): ApiClient & { forAccount(account?: ExtensionAccount): ApiClient } {
  function forAccount(account?: ExtensionAccount): ApiClient {
    return {
      async request(path, init) {
        let session = await auth.readSession();
        if (!session || (account && !sameAccount(session, account))) {
          throw new ApiError({ status: 401, code: "CLIENT_AUTH_REQUIRED" });
        }
        const baseUrl = session.baseUrl;
        const client = createApiClient({
          baseUrl,
          fetchImpl,
          auth: {
            getAccessToken: () => session?.accessToken ?? null,
            async refresh() {
              if (!session || !(await auth.refreshSession(session))) return false;
              const updated = await auth.readSession();
              if (!updated || updated.id !== session.id || !sameAccount(updated, session)) return false;
              session = updated;
              return true;
            },
          },
        });
        return client.request(path, { ...init, redirect: "error" });
      },
    };
  }
  return { ...forAccount(), forAccount };
}
