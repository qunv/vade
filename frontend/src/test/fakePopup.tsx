import { render } from "@testing-library/react";
import { vi } from "vitest";
import { ApiError } from "../core/api/errors";
import {
  serializeError,
  type ExtensionAuthStatus,
  type ExtensionMessageType,
  type ExtensionOutboxStatus,
  type ExtensionRequest,
  type ExtensionResponse,
} from "../core/extension/messages";
import { DEFAULT_EXTENSION_SETTINGS, type ExtensionSettings } from "../core/extension/settings";
import { createMemoryStorageArea } from "../core/storage-area";
import { createPopupPlatform } from "../platform/extension/popup-platform";
import { createExtensionSettingsStore } from "../platform/extension/settings";
import { PopupHostContext } from "../ui/popup/host";
import { PopupApp } from "../ui/popup/PopupApp";
import { Root } from "../ui/Root";
import { testUser } from "./fakePlatform";

export const signedInStatus: ExtensionAuthStatus = { authenticated: true, user: testUser };
export const signedOutStatus: ExtensionAuthStatus = { authenticated: false, user: null };
export const emptyOutbox: ExtensionOutboxStatus = {
  capture: { pending: 0, failed: 0 },
  review: { pending: 0, failed: 0 },
  pending: 0,
  failed: 0,
};

type Handlers = {
  [K in ExtensionMessageType]?: (payload: ExtensionRequest<K>) => ExtensionResponse<K> | Promise<ExtensionResponse<K>>;
};

/** A worker stand-in answering the popup's messages; unknown types behave like an outdated worker. */
export function renderPopup({
  handlers = {},
  settings = {},
  granted = true,
}: {
  handlers?: Handlers;
  settings?: Partial<ExtensionSettings>;
  granted?: boolean;
} = {}) {
  window.localStorage.clear();
  const defaults: Handlers = {
    "auth.status": () => signedOutStatus,
    "auth.sso.providers": () => ({ google: false, apple: false }),
    "outbox.status": () => emptyOutbox,
    "outbox.flush": () => emptyOutbox,
    "capture.senses.preview": () => [],
    "web.open": () => ({ url: "http://localhost:18081/home", handoff: true }),
  };
  const table: Record<string, ((payload: never) => unknown) | undefined> = { ...defaults, ...handlers };
  const sent: { type: string; payload: unknown }[] = [];
  const runtime = {
    sendMessage: vi.fn(async (envelope: { type: string; payload: unknown }) => {
      sent.push({ type: envelope.type, payload: envelope.payload });
      const handler = table[envelope.type];
      if (!handler) throw new Error("Could not establish connection. Receiving end does not exist.");
      try {
        return { ok: true, data: await handler(envelope.payload as never) };
      } catch (error) {
        return { ok: false, error: serializeError(error) };
      }
    }),
    getManifest: () => ({ version: "9.9.9" }),
    reload: vi.fn(),
  };
  const permissions = { request: vi.fn(() => Promise.resolve(granted)) };
  const closeWindow = vi.fn();
  const area = createMemoryStorageArea();
  const onChanged = { addListener: vi.fn(), removeListener: vi.fn() };
  const store = createExtensionSettingsStore({ ...DEFAULT_EXTENSION_SETTINGS, ...settings }, area, onChanged);
  const { platform, host } = createPopupPlatform({ settings: store, runtime, permissions, closeWindow });
  const view = render(
    <Root platform={platform}>
      <PopupHostContext value={host}>
        <PopupApp />
      </PopupHostContext>
    </Root>,
  );
  return {
    ...view,
    runtime,
    permissions,
    closeWindow,
    store,
    area,
    sent,
    sentOf: (type: ExtensionMessageType) => sent.filter((message) => message.type === type).map((m) => m.payload),
  };
}

export const invalidCredentials = () => {
  throw new ApiError({ status: 401, code: "AUTH_INVALID_CREDENTIALS" });
};
