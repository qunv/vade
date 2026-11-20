// Message contract between extension pages / content scripts and the service worker.
// The worker is the only owner of the session (refresh tokens rotate on every use,
// so a second refresher would race it), the API client and the durable outboxes.
import { ApiError } from "../api/errors";
import type { AuthUser, SSOProvider } from "../auth/types";
import type { CaptureOutboxStatus } from "../capture/capture-outbox";
import type { ManualCaptureInput, SensePreview } from "../capture/capture-service";

export interface ExtensionAuthStatus {
  readonly authenticated: boolean;
  readonly user: AuthUser | null;
}

export interface ExtensionOutboxStatus {
  readonly capture: CaptureOutboxStatus;
  readonly review: { readonly pending: number; readonly failed: number };
  readonly pending: number;
  readonly failed: number;
}

/** Request and response payloads per message type. */
export interface ExtensionMessageMap {
  "auth.status": { request: Record<string, never>; response: ExtensionAuthStatus };
  "auth.signin": { request: { email: string; password: string }; response: ExtensionAuthStatus };
  "auth.signup": { request: { displayName: string; email: string; password: string }; response: Record<string, never> };
  "auth.signout": { request: Record<string, never>; response: Record<string, never> };
  "auth.sso.providers": { request: Record<string, never>; response: Readonly<Record<SSOProvider, boolean>> };
  "auth.sso.signin": { request: { provider: SSOProvider }; response: ExtensionAuthStatus };
  /**
   * Authenticated `/v1` call made by the worker on behalf of an extension page.
   * Accepted only from the extension's own pages, never from content scripts.
   */
  "api.request": {
    request: { path: string; method: string; body?: unknown };
    response: unknown;
  };
  "capture.senses.preview": { request: { text: string }; response: SensePreview[] };
  "capture.manual": {
    request: { capture: ManualCaptureInput };
    response: { outcome: "sent" | "pending" | "failed" };
  };
  "outbox.status": { request: Record<string, never>; response: ExtensionOutboxStatus };
  "outbox.flush": { request: Record<string, never>; response: ExtensionOutboxStatus };
  /**
   * Opens a web path (`/home`, `/review?source=notification`, `/library/<id>`) signed in
   * through a one-time handoff; falls back to the plain URL when signed out or offline.
   */
  "web.open": { request: { next: string }; response: { url: string; handoff: boolean } };
}

export type ExtensionMessageType = keyof ExtensionMessageMap;
export type ExtensionRequest<T extends ExtensionMessageType> = ExtensionMessageMap[T]["request"];
export type ExtensionResponse<T extends ExtensionMessageType> = ExtensionMessageMap[T]["response"];

export interface ExtensionEnvelope<T extends ExtensionMessageType = ExtensionMessageType> {
  readonly type: T;
  readonly payload: ExtensionRequest<T>;
}

export interface SerializedApiError {
  readonly status: number;
  readonly code: string;
  readonly serverMessage: string;
}

export type ExtensionReply<T extends ExtensionMessageType = ExtensionMessageType> =
  | { readonly ok: true; readonly data: ExtensionResponse<T> }
  | { readonly ok: false; readonly error: SerializedApiError };

/** Messages a content script may send (Smart Capture adds its own in P5 slice 2). */
export const CONTENT_SCRIPT_MESSAGES: ReadonlySet<ExtensionMessageType> = new Set<ExtensionMessageType>([]);

const MESSAGE_TYPES: ReadonlySet<string> = new Set<ExtensionMessageType>([
  "auth.status",
  "auth.signin",
  "auth.signup",
  "auth.signout",
  "auth.sso.providers",
  "auth.sso.signin",
  "api.request",
  "capture.senses.preview",
  "capture.manual",
  "outbox.status",
  "outbox.flush",
  "web.open",
]);

export function isExtensionEnvelope(value: unknown): value is ExtensionEnvelope {
  if (typeof value !== "object" || value === null) return false;
  const raw = value as { type?: unknown; payload?: unknown };
  return (
    typeof raw.type === "string" &&
    MESSAGE_TYPES.has(raw.type) &&
    typeof raw.payload === "object" &&
    raw.payload !== null
  );
}

/** Errors cross the message boundary as plain data and become ApiError again on the other side. */
export function serializeError(error: unknown): SerializedApiError {
  if (error instanceof ApiError) {
    return { status: error.status, code: error.code, serverMessage: error.serverMessage };
  }
  return { status: 0, code: "CLIENT_EXTENSION_ERROR", serverMessage: error instanceof Error ? error.message : "" };
}

export function deserializeError(error: SerializedApiError): ApiError {
  return new ApiError({ status: error.status, code: error.code, serverMessage: error.serverMessage });
}

/**
 * Only same-origin paths may be opened through a handoff: an absolute or
 * protocol-relative `next` would turn the extension into an open redirect.
 */
export function safeWebPath(next: unknown): string {
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return "/home";
  return next;
}
