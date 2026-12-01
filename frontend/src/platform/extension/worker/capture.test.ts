import { describe, expect, it, vi } from "vitest";
import { createApiClient } from "../../../core/api/client";
import type { AuthSession } from "../../../core/auth/types";
import { createI18n } from "../../../core/i18n/i18n";
import { DEFAULT_EXTENSION_SETTINGS, type ExtensionSettings } from "../../../core/extension/settings";
import {
  createContextMenu,
  createManualCapture,
  extractSelectionContext,
  createSelectionCapture,
  MENU_CAPTURE_SELECTION,
} from "./capture";
import { createWorkerOutbox } from "./outbox";
import { ACCOUNT, API, fakeChrome, fakeFetch, json, ok } from "./testing";

const auth = { getAccessToken: () => "token", refresh: async () => false } as unknown as AuthSession;

function setup(settings: Partial<ExtensionSettings> = {}, handler: Parameters<typeof fakeFetch>[0] = () => ok({})) {
  const fake = fakeChrome();
  const { fetchImpl, calls } = fakeFetch(handler);
  const client = createApiClient({ baseUrl: API, auth, fetchImpl });
  const api = () => client;
  const currentAccount = async () => ACCOUNT;
  const outbox = createWorkerOutbox({ api, local: fake.local, currentAccount, action: fake.api.action });
  const merged = { ...DEFAULT_EXTENSION_SETTINGS, ...settings };
  const getSettings = async () => merged;
  return { fake, calls, outbox, api, currentAccount, getSettings };
}

describe("manual capture", () => {
  it("queues in the unprefixed local outbox, sends and updates the badge", async () => {
    const { fake, calls, outbox, api, currentAccount, getSettings } = setup();
    await fake.local.set({ installationId: "inst-1", installationOwner: ACCOUNT });
    const capture = createManualCapture({
      api,
      local: fake.local,
      currentAccount,
      getSettings,
      outbox,
      version: "9.9.9",
    });
    expect(await capture.captureManual({ text: "  ephemeral " })).toEqual({ outcome: "sent" });
    expect(calls).toHaveLength(1);
    expect(JSON.parse(String(calls[0]?.init.body))).toMatchObject({
      text: "ephemeral",
      source_language: "en",
      translation_language: "vi",
      installation_id: "inst-1",
      metadata: { extension_version: "9.9.9" },
    });
    expect(Object.keys(await fake.local.get(null)).filter((key) => key.startsWith("captureOutbox:"))).toEqual([]);
    expect(fake.api.action.setBadgeText).toHaveBeenCalled();
  });

  it("keeps the capture queued (and badged) when the server is unavailable", async () => {
    const { fake, outbox, api, currentAccount, getSettings } = setup({}, () => json(503, {}));
    const capture = createManualCapture({
      api,
      local: fake.local,
      currentAccount,
      getSettings,
      outbox,
      version: "9.9.9",
    });
    expect(await capture.captureManual({ text: "later" })).toEqual({ outcome: "pending" });
    expect(Object.keys(await fake.local.get(null)).some((key) => key.startsWith("captureOutbox:"))).toBe(true);
    expect(fake.api.action.setBadgeText).toHaveBeenLastCalledWith({ text: "1" });
  });

  it("previews senses with the saved languages", async () => {
    const { fake, calls, outbox, api, currentAccount, getSettings } = setup({ translationLanguage: "ja" }, () =>
      ok({ meanings: [{ position: 1 }] }),
    );
    const capture = createManualCapture({
      api,
      local: fake.local,
      currentAccount,
      getSettings,
      outbox,
      version: "9.9.9",
    });
    expect(await capture.previewSenses("run")).toEqual([{ position: 1 }]);
    expect(JSON.parse(String(calls[0]?.init.body))).toMatchObject({ translation_language: "ja", item_type: "WORD" });
    expect(await capture.previewSenses("   ")).toEqual([]);
  });
});

describe("selection capture", () => {
  const info = {
    menuItemId: MENU_CAPTURE_SELECTION,
    selectionText: "ephemeral",
    frameId: 3,
  } as chrome.contextMenus.OnClickData;
  const tab = { id: 7, url: "https://news.example/a", title: "News" } as chrome.tabs.Tab;
  const context = {
    pageUrl: "https://news.example/a#frag",
    pageTitle: "News!",
    contextSentence: "An ephemeral joy.",
    anchorData: { start_offset: 3, end_offset: 12 },
  };

  async function run(settings: Partial<ExtensionSettings>, executeScript = vi.fn(async () => [{ result: context }])) {
    const s = setup(settings);
    await s.fake.local.set({ installationId: "inst-1", installationOwner: ACCOUNT });
    const capture = createSelectionCapture({
      local: s.fake.local,
      currentAccount: s.currentAccount,
      scripting: { executeScript } as never,
      getSettings: s.getSettings,
      outbox: s.outbox,
      version: "9.9.9",
    });
    await capture(info, tab);
    return { ...s, executeScript, body: JSON.parse(String(s.calls[0]?.init.body)) as Record<string, unknown> };
  }

  it("captures with the page context and installation id", async () => {
    const { body, executeScript } = await run({});
    expect(executeScript).toHaveBeenCalledWith(expect.objectContaining({ target: { tabId: 7, frameIds: [3] } }));
    expect(body).toMatchObject({
      text: "ephemeral",
      source_type: "WEB",
      installation_id: "inst-1",
      page_url: context.pageUrl,
      page_title: "News!",
      context_sentence: "An ephemeral joy.",
      anchor_data: context.anchorData,
      metadata: { extension_version: "9.9.9" },
    });
  });

  it("honours the privacy settings and skips the page script when context is off", async () => {
    const { body, executeScript } = await run({ savePageUrl: false, savePageTitle: false, saveContext: false });
    expect(executeScript).not.toHaveBeenCalled();
    expect(body).toMatchObject({
      text: "ephemeral",
      page_url: null,
      page_title: null,
      context_sentence: null,
      anchor_data: {},
    });
  });

  it("falls back to tab metadata when the page script fails", async () => {
    const { body } = await run(
      {},
      vi.fn(async () => Promise.reject(new Error("no host permission"))),
    );
    expect(body).toMatchObject({
      page_url: "https://news.example/a",
      page_title: "News",
      anchor_data: { frame_id: 3 },
    });
  });
});

describe("extractSelectionContext", () => {
  it("returns null without a selection and the page, context and offsets with one", () => {
    document.title = "Page";
    document.body.innerHTML = "<p>An <b>ephemeral</b> joy.</p>";
    getSelection()?.removeAllRanges();
    expect(extractSelectionContext()).toBeNull();
    const bold = document.querySelector("b")?.firstChild as Node;
    const range = document.createRange();
    range.setStart(bold, 0);
    range.setEnd(bold, 9);
    getSelection()?.addRange(range);
    expect(extractSelectionContext()).toMatchObject({
      pageTitle: "Page",
      contextSentence: "ephemeral",
      anchorData: { start_offset: 0, end_offset: 9 },
    });
  });
});

describe("context menu", () => {
  it("rebuilds a single localized entry, serializing concurrent rebuilds", async () => {
    const fake = fakeChrome();
    const order: string[] = [];
    fake.api.contextMenus.removeAll.mockImplementation(async () => void order.push("remove"));
    fake.api.contextMenus.create.mockImplementation(() => void order.push("create"));
    const menu = createContextMenu({ contextMenus: fake.api.contextMenus, getI18n: async () => createI18n("vi") });
    await Promise.all([menu.sync(), menu.sync()]);
    expect(order).toEqual(["remove", "create", "remove", "create"]);
    expect(fake.api.contextMenus.create).toHaveBeenCalledWith({
      id: MENU_CAPTURE_SELECTION,
      title: createI18n("vi").t("capture.contextMenu"),
      contexts: ["selection"],
    });
  });
});
