import { ApiError } from "../../core/api/errors";
import {
  deserializeError,
  type ExtensionEnvelope,
  type ExtensionMessageType,
  type ExtensionRequest,
  type ExtensionResponse,
  type SerializedApiError,
} from "../../core/extension/messages";
import { extensionUpdateRequiredError, isUpdateRequiredMessage } from "../../core/extension/update-required";

export interface MessageRuntime {
  sendMessage(message: unknown): Promise<unknown>;
}

export interface SendOptions {
  runtime?: MessageRuntime;
  /** Called when the worker is gone or too old, before the error is thrown. */
  onUpdateRequired?: () => void;
}

function isSerializedError(value: unknown): value is SerializedApiError {
  if (typeof value !== "object" || value === null) return false;
  const raw = value as Record<string, unknown>;
  return typeof raw.status === "number" && typeof raw.code === "string" && typeof raw.serverMessage === "string";
}

/**
 * Sends one typed message to the service worker and unwraps its reply. Worker
 * failures arrive as serialized ApiErrors and are rethrown as ApiError, so UI
 * code can map them with `messageKeyFor`.
 */
export async function sendExtensionMessage<T extends ExtensionMessageType>(
  type: T,
  payload: ExtensionRequest<T>,
  { runtime = chrome.runtime, onUpdateRequired }: SendOptions = {},
): Promise<ExtensionResponse<T>> {
  const envelope: ExtensionEnvelope<T> = { type, payload };
  const updateRequired = () => {
    onUpdateRequired?.();
    return extensionUpdateRequiredError();
  };
  let reply: unknown;
  try {
    reply = await runtime.sendMessage(envelope);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (isUpdateRequiredMessage(message)) throw updateRequired();
    throw new ApiError({ code: "CLIENT_EXTENSION_ERROR", serverMessage: message });
  }
  const raw = typeof reply === "object" && reply !== null ? (reply as Record<string, unknown>) : null;
  if (raw?.ok === true) return raw.data as ExtensionResponse<T>;
  if (raw?.ok === false && isSerializedError(raw.error)) {
    if (isUpdateRequiredMessage(raw.error.serverMessage)) throw updateRequired();
    throw deserializeError(raw.error);
  }
  throw new ApiError({ code: "CLIENT_EXTENSION_ERROR", serverMessage: "Extension request failed" });
}
