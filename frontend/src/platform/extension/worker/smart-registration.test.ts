import { describe, expect, it } from "vitest";
import { DEFAULT_EXTENSION_SETTINGS, type ExtensionSettings } from "../../../core/extension/settings";
import { createSmartRegistration, isScriptableURL } from "./smart-registration";
import { fakeChrome } from "./testing";

function setup(settings: Partial<ExtensionSettings>, granted: readonly string[] = []) {
  const fake = fakeChrome();
  fake.api.permissions.contains.mockImplementation(async (query) => granted.includes(query.origins?.[0] ?? ""));
  const merged = { ...DEFAULT_EXTENSION_SETTINGS, ...settings };
  const registration = createSmartRegistration({
    scripting: fake.api.scripting as never,
    permissions: fake.api.permissions,
    tabs: fake.api.tabs,
    getSettings: async () => merged,
  });
  return { fake, registration };
}

describe("smart capture registration", () => {
  it("unregisters and registers nothing while disabled", async () => {
    const { fake, registration } = setup({ smartCaptureEnabled: false }, ["https://*/*"]);
    expect(await registration.sync()).toMatchObject({ enabled: false, matches: [] });
    expect(fake.api.scripting.unregisterContentScripts).toHaveBeenCalledWith({ ids: ["vade-smart-capture"] });
    expect(fake.api.scripting.registerContentScripts).not.toHaveBeenCalled();
  });

  it("stays unregistered when enabled without any granted origin", async () => {
    const { fake, registration } = setup({ smartCaptureEnabled: true });
    expect(await registration.sync()).toEqual({ enabled: true, httpsGranted: false, matches: [], injectedTabs: 0 });
    expect(fake.api.scripting.registerContentScripts).not.toHaveBeenCalled();
  });

  it("registers for localhost only when https was not granted", async () => {
    const { fake, registration } = setup({ smartCaptureEnabled: true }, ["http://localhost/*"]);
    expect(await registration.sync()).toMatchObject({ httpsGranted: false, matches: ["http://localhost/*"] });
    expect(fake.api.scripting.registerContentScripts).toHaveBeenCalledWith([
      {
        id: "vade-smart-capture",
        js: ["smart-capture.js"],
        matches: ["http://localhost/*"],
        runAt: "document_idle",
        persistAcrossSessions: true,
      },
    ]);
  });

  it("registers https and injects into open scriptable tabs only", async () => {
    const { fake, registration } = setup({ smartCaptureEnabled: true }, ["https://*/*", "http://127.0.0.1/*"]);
    fake.api.tabs.query.mockResolvedValue([
      { id: 1, url: "https://a.example/" },
      { id: 2, url: "chrome://extensions/" },
      { url: "https://no-id.example/" },
      { id: 3, url: "http://127.0.0.1:3000/" },
    ] as chrome.tabs.Tab[]);
    const result = await registration.sync();
    expect(result).toMatchObject({
      httpsGranted: true,
      matches: ["http://127.0.0.1/*", "https://*/*"],
      injectedTabs: 2,
    });
    expect(fake.api.tabs.query).toHaveBeenCalledWith({ url: ["http://127.0.0.1/*", "https://*/*"] });
    expect(
      fake.api.scripting.executeScript.mock.calls.map(([arg]) => (arg as { target: { tabId: number } }).target.tabId),
    ).toEqual([1, 3]);
  });

  it("counts only injections that succeed", async () => {
    const { fake, registration } = setup({ smartCaptureEnabled: true }, ["https://*/*"]);
    fake.api.tabs.query.mockResolvedValue([{ id: 1, url: "https://a.example/" }] as chrome.tabs.Tab[]);
    fake.api.scripting.executeScript.mockRejectedValueOnce(new Error("no host permission"));
    expect(await registration.sync()).toMatchObject({ injectedTabs: 0 });
  });

  it("serializes concurrent syncs", async () => {
    const { fake, registration } = setup({ smartCaptureEnabled: true }, ["https://*/*"]);
    const order: string[] = [];
    fake.api.scripting.unregisterContentScripts.mockImplementation(async () => void order.push("unregister"));
    fake.api.scripting.registerContentScripts.mockImplementation(async () => void order.push("register"));
    await Promise.all([registration.sync(), registration.sync()]);
    expect(order).toEqual(["unregister", "register", "unregister", "register"]);
  });

  it("injects into an activated tab only while enabled", async () => {
    const on = setup({ smartCaptureEnabled: true });
    expect(await on.registration.injectIfEnabled(7)).toBe(true);
    expect(on.fake.api.scripting.executeScript).toHaveBeenCalledWith({
      target: { tabId: 7 },
      files: ["smart-capture.js"],
    });
    const off = setup({ smartCaptureEnabled: false });
    expect(await off.registration.injectIfEnabled(7)).toBe(false);
    expect(off.fake.api.scripting.executeScript).not.toHaveBeenCalled();
  });

  it("knows which URLs are scriptable", () => {
    expect(
      ["https://a.example", "http://localhost:3000", "chrome://x", "file:///a", "", undefined].map(isScriptableURL),
    ).toEqual([true, true, false, false, false, false]);
  });
});
