import { describe, expect, it } from "vitest";
import { createWorker } from "./worker";
import { smartIndexStorage } from "./smart-capture";
import {
  ACCOUNT,
  API,
  baseSettings,
  EXTENSION_ID,
  EXTENSION_URL,
  fakeChrome,
  fakeFetch,
  json,
  ok,
  seedSession,
} from "./testing";

const contentScript = {
  id: EXTENSION_ID,
  url: "https://news.example/article",
  tab: { id: 4 },
} as chrome.runtime.MessageSender;
const page = { id: EXTENSION_ID, url: `${EXTENSION_URL}popup.html` } as chrome.runtime.MessageSender;

const resilient = {
  normalized: "resilient",
  id: "v1",
  displayText: "Resilient",
  primaryMeaning: "kiên cường",
  sourceLanguage: "en",
  translationLanguage: "vi",
  phonetic: "/rɪˈzɪliənt/",
  learningState: "NEW",
  enrichmentStatus: "READY",
};

async function setup(handler: Parameters<typeof fakeFetch>[0] = () => ok({}), settings: object = {}, signedIn = true) {
  const fake = fakeChrome();
  await fake.local.set({
    settings: { ...baseSettings, ...settings },
    installationId: "inst-1",
    installationOwner: ACCOUNT,
  });
  if (signedIn) await seedSession(fake);
  const { fetchImpl, calls } = fakeFetch(handler);
  const worker = createWorker(fake.chrome, { fetchImpl, languages: () => ["en-US"] });
  const send = (type: string, payload: object = {}, sender = contentScript) => worker.route({ type, payload }, sender);
  return { fake, calls, worker, send };
}

const body = (call: { init: RequestInit } | undefined) => JSON.parse(String(call?.init.body));

describe("smart.lookup", () => {
  it("returns the exact item for the saved language pair, with copy and privacy config", async () => {
    const { fake, send } = await setup(undefined, { savePageTitle: false, themeMode: "dark" });
    await smartIndexStorage(fake.local, ACCOUNT).set({ smartCaptureIndex: [resilient] });
    const reply = await send("smart.lookup", { text: " RESILIENT " });
    expect(reply).toMatchObject({
      ok: true,
      data: {
        authenticated: true,
        item: { id: "v1" },
        needsMeaningPreview: false,
        config: { savePageUrl: true, savePageTitle: false, saveContext: true, themeMode: "dark", uiLocale: "system" },
        copy: { readyToSave: "EN → VI · Not saved yet", savedForPair: "EN → VI · Saved" },
      },
    });
  });

  it("falls back to another language pair and asks for a meaning preview", async () => {
    const { fake, send } = await setup();
    await smartIndexStorage(fake.local, ACCOUNT).set({
      smartCaptureIndex: [{ ...resilient, translationLanguage: "ja" }],
    });
    expect(await send("smart.lookup", { text: "resilient" })).toMatchObject({
      ok: true,
      data: { item: { translationLanguage: "ja" }, needsMeaningPreview: true },
    });
  });

  it("asks for a preview when the exact item has no meaning yet", async () => {
    const { fake, send } = await setup();
    await smartIndexStorage(fake.local, ACCOUNT).set({ smartCaptureIndex: [{ ...resilient, primaryMeaning: "" }] });
    expect(await send("smart.lookup", { text: "resilient" })).toMatchObject({
      ok: true,
      data: { needsMeaningPreview: true },
    });
  });

  it("does not reveal the index when signed out", async () => {
    const { fake, send } = await setup(undefined, {}, false);
    await smartIndexStorage(fake.local, ACCOUNT).set({ smartCaptureIndex: [resilient] });
    expect(await send("smart.lookup", { text: "resilient" })).toMatchObject({
      ok: true,
      data: { authenticated: false, item: null, needsMeaningPreview: false },
    });
  });
});

describe("smart.preview", () => {
  const detail = {
    id: "v1",
    item: { id: "i1" },
    translation_language: "vi",
    meanings: [
      {
        id: "m1",
        position: 1,
        meaning_text: "kiên cường",
        part_of_speech: "adj",
        definition_en: "tough",
        is_primary: true,
      },
      { id: "m2", position: 2, meaning_text: "đàn hồi", part_of_speech: "adj", definition_en: "springy" },
    ],
  };

  it("uses the library meanings of the same target language", async () => {
    const { calls, send } = await setup((url) => (url.endsWith("/v1/vocabulary/v1") ? ok(detail) : ok({})));
    const reply = await send("smart.preview", { preview: { text: "resilient", existingId: "v1" } });
    expect(reply).toMatchObject({ ok: true, data: { provider: "library", selectedPosition: 1 } });
    expect(calls.map((call) => call.path)).toEqual(["/v1/vocabulary/v1"]);
  });

  it("falls back to the lexical preview for another target language, dropping context when disabled", async () => {
    const { calls, send } = await setup(
      (url) =>
        url.endsWith("/v1/vocabulary/v1")
          ? ok({ ...detail, translation_language: "ja" })
          : ok({ provider: "dictionary", meanings: [{ position: 1, meaning_text: "kiên cường", recommended: true }] }),
      { saveContext: false },
    );
    const reply = await send("smart.preview", {
      preview: { text: "resilient", existingId: "v1", contextSentence: "She is resilient." },
    });
    expect(reply).toMatchObject({ ok: true, data: { provider: "dictionary", selectedPosition: 1 } });
    expect(body(calls[1])).toMatchObject({
      text: "resilient",
      source_language: "en",
      translation_language: "vi",
      item_type: "WORD",
      context_sentence: null,
    });
  });

  it("falls back when the detail request fails and keeps the context when enabled", async () => {
    const { calls, send } = await setup((url) =>
      url.endsWith("/v1/vocabulary/v1") ? json(500, {}) : ok({ meanings: [{ position: 1, meaning_text: "x" }] }),
    );
    await send("smart.preview", { preview: { text: "resilient", existingId: "v1", contextSentence: "ctx" } });
    expect(body(calls.at(-1))).toMatchObject({ context_sentence: "ctx" });
  });

  it("is refused when signed out", async () => {
    const { calls, send } = await setup(undefined, {}, false);
    expect(await send("smart.preview", { preview: { text: "resilient" } })).toMatchObject({
      ok: false,
      error: { serverMessage: "Sign in to Vade before saving" },
    });
    expect(calls).toEqual([]);
  });
});

describe("smart.capture", () => {
  const request = {
    text: "  resilient ",
    pageUrl: "https://news.example/a",
    pageTitle: "News",
    contextSentence: "She is resilient.",
    contextBefore: null,
    contextAfter: null,
    anchorData: { start_offset: 7, end_offset: 16 },
    preferredSense: { position: 2, part_of_speech: "adj", definition_en: "springy" },
  };

  it("queues, remembers the pending item, sends and returns counts and the item", async () => {
    const { fake, calls, send } = await setup((url) =>
      url.endsWith("/v1/vocabulary/captures")
        ? ok({ id: "v9" })
        : url.includes("/v1/vocabulary?")
          ? ok({ items: [{ id: "v9", display_text: "resilient", source_language: "en", translation_language: "vi" }] })
          : ok({}),
    );
    const reply = await send("smart.capture", { capture: request });
    expect(reply).toMatchObject({ ok: true, data: { pending: 0, failed: 0, item: { id: "v9" } } });
    expect(body(calls[0])).toMatchObject({
      text: "resilient",
      source_type: "WEB",
      installation_id: "inst-1",
      page_url: "https://news.example/a",
      page_title: "News",
      context_sentence: "She is resilient.",
      anchor_data: { start_offset: 7, end_offset: 16 },
      metadata: { extension_version: "9.9.9", capture_surface: "selection_bubble" },
    });
    expect(body(calls[0]).metadata.preferred_sense).toEqual({
      position: 2,
      part_of_speech: "adj",
      definition_en: "springy",
    });
    expect(calls.map((call) => call.path)).toEqual(["/v1/vocabulary/captures", "/v1/vocabulary?limit=100"]);
    expect(Object.keys(await fake.local.get(null)).some((key) => key.startsWith("captureOutbox:"))).toBe(false);
  });

  it("re-applies the privacy settings whatever the page script sent", async () => {
    const { calls, send } = await setup(undefined, { savePageUrl: false, savePageTitle: false, saveContext: false });
    await send("smart.capture", { capture: request });
    expect(body(calls[0])).toMatchObject({
      page_url: null,
      page_title: null,
      context_sentence: null,
      context_before: null,
      context_after: null,
      anchor_data: {},
    });
  });

  it("keeps the word as pending-sync when the server is unavailable", async () => {
    const { fake, send } = await setup(() => json(503, {}));
    const reply = await send("smart.capture", { capture: request });
    expect(reply).toMatchObject({
      ok: true,
      data: { pending: 1, failed: 0, item: { id: null, normalized: "resilient", enrichmentStatus: "PENDING_SYNC" } },
    });
    expect((await smartIndexStorage(fake.local, ACCOUNT).get("smartCaptureIndex")).smartCaptureIndex).toHaveLength(1);
    expect(Object.keys(await fake.local.get(null)).some((key) => key.startsWith("captureOutbox:"))).toBe(true);
  });

  it("is refused when signed out and queues nothing", async () => {
    const { fake, send } = await setup(undefined, {}, false);
    expect(await send("smart.capture", { capture: request })).toMatchObject({ ok: false });
    expect(Object.keys(await fake.local.get(null)).some((key) => key.startsWith("captureOutbox:"))).toBe(false);
  });
});

describe("smart.open", () => {
  const handoff = (url: string) =>
    url.endsWith("/handoff") ? ok({ code: "c0de", handoff_url: `${API}/auth/handoff` }) : ok({});

  it("opens the word in the web app through a handoff", async () => {
    const { fake, send } = await setup(handoff);
    expect(await send("smart.open", { id: "a b/1" })).toMatchObject({ ok: true, data: { handoff: true } });
    expect(fake.api.tabs.create).toHaveBeenCalledWith({
      url: `${API}/auth/handoff#code=c0de&next=${encodeURIComponent("/library/a%20b%2F1")}`,
    });
  });

  it("opens the Library when there is no id, and the plain URL when signed out", async () => {
    const { fake, send } = await setup(handoff, {}, false);
    expect(await send("smart.open", {})).toMatchObject({ ok: true, data: { handoff: false, url: `${API}/library` } });
    expect(fake.api.tabs.create).toHaveBeenCalledWith({ url: `${API}/library` });
  });

  it("is also available to extension pages", async () => {
    const { send } = await setup(handoff);
    expect(await send("smart.open", {}, page)).toMatchObject({ ok: true });
  });
});
