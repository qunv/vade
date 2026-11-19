import { apiErrorFromResponse, isRecord, networkError } from "./errors";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Unwraps the server's `{ meta, data }` envelope. */
export function unwrapResponse(payload: unknown): unknown {
  if (!isRecord(payload)) return payload;
  if (Object.prototype.hasOwnProperty.call(payload, "data")) return payload.data;
  if (Object.prototype.hasOwnProperty.call(payload, "result")) return payload.result;
  return payload;
}

export async function safeJSON(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/** Sends a request and returns the unwrapped body, or throws an ApiError. */
export async function requestJSON(fetchImpl: FetchLike, url: string, init: RequestInit): Promise<unknown> {
  let response: Response;
  try {
    response = await fetchImpl(url, init);
  } catch {
    throw networkError();
  }
  const body = await safeJSON(response);
  if (!response.ok) throw apiErrorFromResponse(body, response.status);
  return response.status === 204 ? null : unwrapResponse(body);
}
