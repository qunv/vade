import type { ApiClient } from "../../../core/api/client";
import {
  CONTENT_SCRIPT_MESSAGES,
  isExtensionEnvelope,
  serializeError,
  type ExtensionMessageType,
  type ExtensionReply,
  type ExtensionRequest,
  type ExtensionResponse,
  type SerializedApiError,
} from "../../../core/extension/messages";

export type MessageHandlers = {
  [T in Exclude<ExtensionMessageType, "api.request">]: (payload: ExtensionRequest<T>) => Promise<ExtensionResponse<T>>;
};

const API_METHODS: ReadonlySet<string> = new Set(["GET", "POST", "PATCH", "PUT", "DELETE"]);

const rejection = (code: string, status: number): ExtensionReply => ({
  ok: false,
  error: { status, code, serverMessage: "" } satisfies SerializedApiError,
});

/** `/v1/` only, and no segment that could walk out of it once the URL is normalized. */
function isSafeApiPath(path: unknown): path is string {
  return (
    typeof path === "string" &&
    path.startsWith("/v1/") &&
    !path.includes("\\") &&
    ![...path].some((char) => char.charCodeAt(0) < 0x20) &&
    !path
      .split(/[?#]/)[0]
      ?.split("/")
      .some((segment) => segment === ".." || segment === ".")
  );
}

export function createMessageRouter({
  handlers,
  api,
  extensionId,
  extensionUrl,
}: {
  handlers: MessageHandlers;
  api: ApiClient;
  extensionId: string;
  /** `chrome.runtime.getURL("")`: every extension page lives under it. */
  extensionUrl: string;
}) {
  // An extension page (the popup, or popup.html opened in a tab) has an extension URL;
  // a content script reports the URL of the web page it runs in.
  const isExtensionPage = (sender: chrome.runtime.MessageSender) =>
    sender.id === extensionId && Boolean(sender.url?.startsWith(extensionUrl));

  return async function route(message: unknown, sender: chrome.runtime.MessageSender): Promise<ExtensionReply> {
    if (!isExtensionEnvelope(message) || message.payload === null) return rejection("CLIENT_INVALID_MESSAGE", 0);
    if (sender.id !== extensionId) return rejection("CLIENT_FORBIDDEN_SENDER", 403);
    // Content scripts run in web pages and are untrusted: they get an explicit allow-list only.
    if (!isExtensionPage(sender) && !CONTENT_SCRIPT_MESSAGES.has(message.type)) {
      return rejection("CLIENT_FORBIDDEN_SENDER", 403);
    }
    try {
      if (message.type === "api.request") {
        if (!isExtensionPage(sender)) return rejection("CLIENT_FORBIDDEN_SENDER", 403);
        const { path, method, body } = message.payload as ExtensionRequest<"api.request">;
        const verb = typeof method === "string" ? method.toUpperCase() : "";
        if (!isSafeApiPath(path) || !API_METHODS.has(verb)) return rejection("CLIENT_INVALID_API_REQUEST", 400);
        const data = await api.request(path, {
          method: verb,
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        return { ok: true, data };
      }
      const handler = handlers[message.type] as (payload: unknown) => Promise<unknown>;
      return { ok: true, data: await handler(message.payload) } as ExtensionReply;
    } catch (error) {
      return { ok: false, error: serializeError(error) };
    }
  };
}
