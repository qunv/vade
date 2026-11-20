// The popup talks to a service worker that Chrome may have replaced (extension update or
// reload). Messages then fail with a transport error; the popup shows a "reload" notice.
import { ApiError } from "../api/errors";

export const EXTENSION_UPDATE_REQUIRED_CODE = "CLIENT_EXTENSION_UPDATE_REQUIRED";

export function extensionUpdateRequiredError(): ApiError {
  return new ApiError({ code: EXTENSION_UPDATE_REQUIRED_CODE });
}

export function isExtensionUpdateRequired(error: unknown): boolean {
  return error instanceof ApiError && error.code === EXTENSION_UPDATE_REQUIRED_CODE;
}

/** Transport failures that mean the page outlived its worker or the worker predates the page. */
export function isUpdateRequiredMessage(message: string): boolean {
  return (
    message === "Unsupported extension message" ||
    message.includes("Extension context invalidated") ||
    message.includes("Receiving end does not exist") ||
    message.includes("Could not establish connection")
  );
}
