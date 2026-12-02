import type { AuthSession } from "../auth/types";
import { ApiError } from "./errors";
import { requestJSON, type FetchLike } from "./http";

export interface ApiClient {
  /** Calls a Bearer-protected `/v1` endpoint and returns the unwrapped `data`. */
  request<T = unknown>(path: string, init?: RequestInit): Promise<T>;
}

/**
 * Authenticated API access shared by every platform. On a 401 it refreshes once
 * (refresh is serialized by the AuthSession) and retries the request.
 */
export function createApiClient({
  baseUrl,
  auth,
  fetchImpl = (input, init) => fetch(input, init),
}: {
  baseUrl: string;
  auth: Pick<AuthSession, "getAccessToken" | "refresh">;
  fetchImpl?: FetchLike;
}): ApiClient {
  const base = baseUrl.replace(/\/+$/, "");

  async function send<T>(path: string, init: RequestInit, retryAuth: boolean): Promise<T> {
    const token = auth.getAccessToken();
    if (!token) throw new ApiError({ status: 401, code: "CLIENT_AUTH_REQUIRED" });
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);
    if (init.body !== undefined && init.body !== null && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    try {
      return (await requestJSON(fetchImpl, `${base}${path}`, { ...init, headers })) as T;
    } catch (error) {
      if (retryAuth && error instanceof ApiError && error.status === 401 && (await auth.refresh())) {
        return send<T>(path, init, false);
      }
      throw error;
    }
  }

  return { request: <T>(path: string, init: RequestInit = {}) => send<T>(path, init, true) };
}
