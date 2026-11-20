import { createApiClient, type ApiClient } from "../../../core/api/client";
import type { FetchLike } from "../../../core/api/http";
import type { WorkerAuth } from "../auth";

/**
 * ApiClient for the worker. The worker can be restarted at any time, so the session is re-read
 * from storage and the API base URL from settings before every request.
 */
export function createWorkerApi({
  auth,
  getBaseUrl,
  fetchImpl,
}: {
  auth: WorkerAuth;
  getBaseUrl: () => Promise<string>;
  fetchImpl?: FetchLike;
}): ApiClient {
  return {
    async request(path, init) {
      await auth.hydrate();
      const client = createApiClient({ baseUrl: await getBaseUrl(), auth, fetchImpl });
      return client.request(path, init);
    },
  };
}
