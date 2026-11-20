import { createContext, use } from "react";
import type { ExtensionMessageType, ExtensionRequest, ExtensionResponse } from "../../core/extension/messages";
import type { ExtensionSettings } from "../../core/extension/settings";

/**
 * What the popup needs from the browser beyond the Platform ports. `ui/` cannot
 * touch `chrome.*`, so src/platform/extension/popup-platform.ts implements this.
 */
export interface PopupHost {
  /** Typed message to the service worker (capture, outbox, web handoff). */
  send<T extends ExtensionMessageType>(type: T, payload: ExtensionRequest<T>): Promise<ExtensionResponse<T>>;
  readonly settings: {
    get(): ExtensionSettings;
    /** Validates and persists; rejects an invalid API URL. */
    save(patch: Partial<ExtensionSettings>): Promise<ExtensionSettings>;
  };
  /** Must be called straight from a click handler: Chrome needs the user gesture. */
  requestOrigins(patterns: readonly string[]): Promise<boolean>;
  closeWindow(): void;
  /** Reloads the extension (used after an update left the popup talking to a stale worker). */
  reload(): void;
  /** True once a message failed because the worker is gone or too old. */
  readonly updateRequired: { get(): boolean; subscribe(listener: () => void): () => void };
}

export const PopupHostContext = createContext<PopupHost | null>(null);

export function usePopupHost(): PopupHost {
  const host = use(PopupHostContext);
  if (!host) throw new Error("usePopupHost must be used inside <PopupHostContext>");
  return host;
}
