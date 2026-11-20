import { ApiError, messageKeyFor } from "../../core/api/errors";
import { InvalidApiBaseUrlError } from "../../core/extension/settings";

export type MessageKind = "success" | "pending" | "error";
export interface PopupMessage {
  readonly text: string;
  readonly kind: MessageKind;
}

/** An error whose text is already localized (e.g. a refused permission). */
export class UserFacingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserFacingError";
  }
}

export interface PopupActions {
  busy: boolean;
  notify(text: string, kind: MessageKind): void;
  /** Runs one user action: disables the buttons, clears the message and reports a failure. */
  run(action: () => Promise<void>): Promise<void>;
}

export function errorText(error: unknown, t: (key: string) => string): string {
  if (error instanceof InvalidApiBaseUrlError) return t("settings.apiUrlInvalid");
  if (error instanceof UserFacingError) return error.message;
  return t(error instanceof ApiError ? messageKeyFor(error) : "errors.generic");
}
