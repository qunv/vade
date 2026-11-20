import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SmartLookupResult } from "../../../core/extension/messages";
import {
  buildSmartCaptureCopy,
  buildSmartSensePreview,
  type SmartIndexItem,
} from "../../../core/capture/smart-capture";
import { createI18n } from "../../../core/i18n/i18n";
import { HOST_ID, installSmartCapture } from "./content";

const copy = buildSmartCaptureCopy(createI18n("en"), { sourceLanguage: "en", translationLanguage: "vi" });
const config = { savePageUrl: true, savePageTitle: true, saveContext: true, themeMode: "light", uiLocale: "en" };
const saved: SmartIndexItem = {
  normalized: "resilient",
  id: "v1",
  displayText: "resilient",
  primaryMeaning: "kiên cường",
  sourceLanguage: "en",
  translationLanguage: "vi",
  phonetic: "/rɪˈzɪliənt/",
  learningState: "NEW",
  enrichmentStatus: "READY",
};
const preview = buildSmartSensePreview({
  provider: "dictionary",
  meanings: [
    { position: 1, meaning_text: "kiên cường", part_of_speech: "adj", definition_en: "tough", recommended: true },
    { position: 2, meaning_text: "đàn hồi", part_of_speech: "adj", definition_en: "springy" },
  ],
});

type Handler = (type: string, payload: Record<string, unknown>) => unknown;

function lookup(overrides: Partial<SmartLookupResult> = {}): SmartLookupResult {
  return { authenticated: true, copy, config, item: null, needsMeaningPreview: false, ...overrides };
}

function setup(handler: Handler) {
  const sendMessage = vi.fn(async (message: unknown) => {
    const { type, payload } = message as { type: string; payload: Record<string, unknown> };
    try {
      return { ok: true, data: await handler(type, payload) };
    } catch (error) {
      return { ok: false, error: { status: 0, code: "X", serverMessage: error instanceof Error ? error.message : "" } };
    }
  });
  const dispose = installSmartCapture({ sendMessage });
  return { sendMessage, dispose };
}

const types = (sendMessage: { mock: { calls: unknown[][] } }) =>
  sendMessage.mock.calls.map(([message]) => (message as { type: string }).type);

const host = () => document.getElementById(HOST_ID);
const shadow = () => host()?.shadowRoot ?? null;
const shell = () => shadow()?.querySelector<HTMLElement>(".shell") ?? null;
const text = (selector: string) => shadow()?.querySelector(selector)?.textContent ?? null;
const visible = () => Boolean(host() && !host()?.hidden);
const waitFor = <T>(assertion: () => T) => vi.waitFor(assertion, { timeout: 3000 });

function select(word = "resilient") {
  const paragraph = document.querySelector("#source");
  const node = paragraph?.firstChild;
  if (!paragraph || !node) throw new Error("fixture missing");
  const start = (node.textContent ?? "").indexOf(word);
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, start + word.length);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  return paragraph;
}

const mouseup = () => select().dispatchEvent(new MouseEvent("mouseup", { bubbles: true, composed: true }));

beforeAll(() => {
  // jsdom does no layout: give every selection a rectangle so the bubble has somewhere to go.
  Range.prototype.getBoundingClientRect = () =>
    ({ left: 100, right: 160, top: 200, bottom: 220, width: 60, height: 20, x: 100, y: 200 }) as DOMRect;
});

let dispose: (() => void) | undefined;

beforeEach(() => {
  document.title = "News article";
  document.body.innerHTML = `<button id="before">before</button><p id="source">The resilient student kept going.</p><input id="field" value="resilient">`;
});

afterEach(() => {
  dispose?.();
  dispose = undefined;
  window.getSelection()?.removeAllRanges();
  document.getElementById(HOST_ID)?.remove();
  vi.restoreAllMocks();
});

describe("Smart Capture bubble", () => {
  it("renders the bubble for a selection, previews meanings and saves the chosen sense", async () => {
    const calls = setup((type, payload) => {
      if (type === "smart.lookup") return lookup();
      if (type === "smart.preview") return preview;
      if (type === "smart.capture") return { pending: 0, failed: 0, item: { ...saved } };
      throw new Error(`unexpected ${type} ${JSON.stringify(payload)}`);
    });
    dispose = calls.dispose;
    mouseup();
    await waitFor(() => expect(text(".term")).toBe("resilient"));
    expect(shell()?.getAttribute("role")).toBe("dialog");
    await waitFor(() => expect(shell()?.dataset.state).toBe("preview-ready"));
    expect(text(".meta")).toBe(copy.readyToSave);
    expect(shadow()?.querySelectorAll(".sense-choice")).toHaveLength(2);
    expect(calls.sendMessage).toHaveBeenCalledWith({ type: "smart.lookup", payload: { text: "resilient" } });
    expect(calls.sendMessage).toHaveBeenCalledWith({
      type: "smart.preview",
      payload: {
        preview: { text: "resilient", existingId: null, contextSentence: "The resilient student kept going." },
      },
    });

    const second = shadow()?.querySelectorAll<HTMLInputElement>(".sense-choice input")[1];
    second?.click();
    shadow()?.querySelector<HTMLButtonElement>("button.primary")?.click();
    await waitFor(() => expect(shell()?.dataset.state).toBe("saved"));
    expect(calls.sendMessage).toHaveBeenCalledWith({
      type: "smart.capture",
      payload: {
        capture: {
          text: "resilient",
          pageUrl: location.href,
          pageTitle: "News article",
          contextSentence: "The resilient student kept going.",
          contextBefore: null,
          contextAfter: null,
          anchorData: { start_offset: 4, end_offset: 13 },
          preferredSense: { position: 2, part_of_speech: "adj", definition_en: "springy" },
        },
      },
    });
    expect(text(".saved-meaning")).toBe("kiên cường");
  });

  it("honours the privacy config: no page URL, title or context", async () => {
    const calls = setup((type) => {
      if (type === "smart.lookup")
        return lookup({ config: { ...config, savePageUrl: false, savePageTitle: false, saveContext: false } });
      if (type === "smart.preview") return { senses: [] };
      return { pending: 1, failed: 0, item: null };
    });
    dispose = calls.dispose;
    mouseup();
    await waitFor(() => expect(shell()?.dataset.state).toBe("ready"));
    expect(calls.sendMessage).toHaveBeenCalledWith({
      type: "smart.preview",
      payload: { preview: { text: "resilient", existingId: null, contextSentence: null } },
    });
    shadow()?.querySelector<HTMLButtonElement>("button.primary")?.click();
    await waitFor(() => expect(types(calls.sendMessage)).toContain("smart.capture"));
    expect(calls.sendMessage).toHaveBeenCalledWith({
      type: "smart.capture",
      payload: {
        capture: {
          text: "resilient",
          pageUrl: null,
          pageTitle: null,
          contextSentence: null,
          contextBefore: null,
          contextAfter: null,
          anchorData: {},
          preferredSense: null,
        },
      },
    });
    await waitFor(() => expect(text(".meta")).toBe(copy.savedLocalPending));
  });

  it("shows a saved word with its meaning and opens it in the web app", async () => {
    const calls = setup((type) => (type === "smart.lookup" ? lookup({ item: saved }) : {}));
    dispose = calls.dispose;
    mouseup();
    await waitFor(() => expect(shell()?.dataset.state).toBe("saved"));
    expect(text(".meta")).toBe(copy.savedForPair);
    expect(text(".saved-meaning")).toBe("kiên cường");
    expect(types(calls.sendMessage)).toEqual(["smart.lookup"]);
    shadow()?.querySelector<HTMLButtonElement>("button.text-action")?.click();
    await waitFor(() => expect(calls.sendMessage).toHaveBeenCalledWith({ type: "smart.open", payload: { id: "v1" } }));
  });

  it("asks a signed-out reader to sign in and never previews", async () => {
    const calls = setup((type) => (type === "smart.lookup" ? lookup({ authenticated: false }) : {}));
    dispose = calls.dispose;
    mouseup();
    await waitFor(() => expect(shell()?.dataset.state).toBe("signin"));
    expect(text(".meta")).toBe(copy.signIn);
    shadow()?.querySelector<HTMLButtonElement>("button.primary")?.click();
    await waitFor(() => expect(calls.sendMessage).toHaveBeenCalledWith({ type: "smart.open", payload: {} }));
    expect(types(calls.sendMessage)).not.toContain("smart.preview");
  });

  it("shows an error state with a close button when the worker is unreachable", async () => {
    const calls = setup(() => {
      throw new Error("down");
    });
    dispose = calls.dispose;
    mouseup();
    await waitFor(() => expect(shell()?.dataset.state).toBe("error"));
    shadow()?.querySelector<HTMLButtonElement>("button.secondary")?.click();
    expect(visible()).toBe(false);
  });

  it("lets the learner retry when saving fails", async () => {
    const calls = setup((type) => {
      if (type === "smart.lookup") return lookup();
      if (type === "smart.preview") return { senses: [] };
      throw new Error("Sign in to Vade before saving");
    });
    dispose = calls.dispose;
    mouseup();
    await waitFor(() => expect(shell()?.dataset.state).toBe("ready"));
    const save = shadow()?.querySelector<HTMLButtonElement>("button.primary");
    save?.click();
    await waitFor(() => expect(text(".meta")).toBe("Sign in to Vade before saving"));
    expect(save?.disabled).toBe(false);
    expect(save?.textContent).toBe(copy.retrySave);
  });

  it("renders page-controlled text as text, never as markup", async () => {
    const calls = setup((type) => {
      if (type === "smart.lookup") return lookup();
      return buildSmartSensePreview({ meanings: [{ position: 1, meaning_text: "<img src=x onerror=alert(1)>" }] });
    });
    dispose = calls.dispose;
    const source = document.querySelector("#source") as HTMLElement;
    source.textContent = "A <b>bold</b> claim";
    window.getSelection()?.selectAllChildren(source);
    document.dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowRight", shiftKey: true, bubbles: true }));
    await waitFor(() => expect(shell()?.dataset.state).toBe("preview-ready"));
    expect(text(".term")).toBe("A <b>bold</b> claim");
    expect(shadow()?.querySelector("img, b")).toBeNull();
  });

  it("ignores selections inside editable fields, empty and over-long selections", async () => {
    const calls = setup(() => lookup());
    dispose = calls.dispose;
    const field = document.querySelector<HTMLInputElement>("#field");
    field?.focus();
    field?.setSelectionRange(0, 4);
    document.body.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    const source = document.querySelector("#source") as HTMLElement;
    source.textContent = "x".repeat(300);
    window.getSelection()?.selectAllChildren(source);
    document.body.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(calls.sendMessage).not.toHaveBeenCalled();
    expect(visible()).toBe(false);
  });
});

describe("dismissal and focus", () => {
  it("dismisses on an outside click even when the host page swallows document-level events", async () => {
    const swallow = (event: Event) => event.stopImmediatePropagation();
    for (const name of ["pointerdown", "mousedown", "click", "mouseup"]) document.addEventListener(name, swallow, true);
    const calls = setup((type) => (type === "smart.lookup" ? lookup({ item: saved }) : {}));
    dispose = calls.dispose;
    try {
      select().dispatchEvent(new MouseEvent("mouseup", { bubbles: true, composed: true }));
      // The page swallowed the document-level mouseup, but the window capture listener still sees it.
      await waitFor(() => expect(visible()).toBe(true));
      document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, composed: true }));
      expect(visible()).toBe(false);
      expect(host()?.hidden).toBe(true);
    } finally {
      for (const name of ["pointerdown", "mousedown", "click", "mouseup"])
        document.removeEventListener(name, swallow, true);
    }
  });

  it("does not dismiss for events inside the bubble, and the same selection does not reopen it", async () => {
    const calls = setup((type) => (type === "smart.lookup" ? lookup({ item: saved }) : {}));
    dispose = calls.dispose;
    mouseup();
    await waitFor(() => expect(visible()).toBe(true));
    shell()?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, composed: true }));
    expect(visible()).toBe(true);

    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, composed: true }));
    expect(visible()).toBe(false);
    const lookups = calls.sendMessage.mock.calls.length;
    mouseup(); // the selection is unchanged: the click that dismissed must not reopen it
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(visible()).toBe(false);
    expect(calls.sendMessage.mock.calls.length).toBe(lookups);
  });

  it("closes from the close button", async () => {
    const calls = setup((type) => (type === "smart.lookup" ? lookup({ item: saved }) : {}));
    dispose = calls.dispose;
    mouseup();
    await waitFor(() => expect(shell()?.dataset.state).toBe("saved"));
    shadow()?.querySelector<HTMLButtonElement>("button.icon:last-child")?.click();
    expect(visible()).toBe(false);
  });

  it("hides on scroll and resize", async () => {
    const calls = setup((type) => (type === "smart.lookup" ? lookup({ item: saved }) : {}));
    dispose = calls.dispose;
    mouseup();
    await waitFor(() => expect(visible()).toBe(true));
    window.dispatchEvent(new Event("scroll"));
    expect(visible()).toBe(false);
    mouseup();
    await waitFor(() => expect(visible()).toBe(true));
    window.dispatchEvent(new Event("resize"));
    expect(visible()).toBe(false);
  });

  it("moves keyboard-selection focus into the dialog and Escape restores it", async () => {
    const calls = setup((type) => (type === "smart.lookup" ? lookup({ item: saved }) : {}));
    dispose = calls.dispose;
    const before = document.querySelector<HTMLElement>("#before");
    before?.focus();
    select();
    document.dispatchEvent(
      new KeyboardEvent("keyup", { key: "ArrowRight", shiftKey: true, bubbles: true, composed: true }),
    );
    await waitFor(() => {
      expect(visible()).toBe(true);
      expect(document.activeElement).toBe(host());
      expect(shadow()?.activeElement).toBe(shell());
    });
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }));
    expect(host()?.hidden).toBe(true);
    expect(document.activeElement).toBe(before);
  });

  it("ignores keyup without shift or with a non-arrow key", async () => {
    const calls = setup(() => lookup());
    dispose = calls.dispose;
    select();
    document.dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowRight", bubbles: true }));
    document.dispatchEvent(new KeyboardEvent("keyup", { key: "a", shiftKey: true, bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(calls.sendMessage).not.toHaveBeenCalled();
  });
});

describe("instance takeover", () => {
  it("replaces a legacy instance: aborts it, removes its stale host and keeps one host", async () => {
    const abort = vi.fn();
    const disconnect = vi.fn();
    Object.assign(globalThis, {
      __vadeSmartCaptureController: { abort },
      __vadeSmartCaptureHostGuard: { disconnect },
    });
    const stale = document.createElement("div");
    stale.id = HOST_ID;
    document.documentElement.append(stale);

    const calls = setup((type) => (type === "smart.lookup" ? lookup({ item: saved }) : {}));
    dispose = calls.dispose;
    expect(abort).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll(`#${HOST_ID}`)).toHaveLength(0);
    mouseup();
    await waitFor(() => expect(visible()).toBe(true));
    expect(document.querySelectorAll(`#${HOST_ID}`)).toHaveLength(1);
  });

  it("a re-injected instance takes over and the older one stops reacting", async () => {
    const first = setup((type) => (type === "smart.lookup" ? lookup({ item: saved }) : {}));
    const second = setup((type) => (type === "smart.lookup" ? lookup({ item: saved }) : {}));
    dispose = second.dispose;
    mouseup();
    await waitFor(() => expect(visible()).toBe(true));
    expect(first.sendMessage).not.toHaveBeenCalled();
    expect(second.sendMessage).toHaveBeenCalled();
    expect(document.querySelectorAll(`#${HOST_ID}`)).toHaveLength(1);
    first.dispose();
  });

  it("removes a duplicate host injected by the page while the instance owns the document", async () => {
    const calls = setup((type) => (type === "smart.lookup" ? lookup({ item: saved }) : {}));
    dispose = calls.dispose;
    mouseup();
    await waitFor(() => expect(visible()).toBe(true));
    const duplicate = document.createElement("div");
    duplicate.id = HOST_ID;
    document.documentElement.append(duplicate);
    await waitFor(() => expect(document.querySelectorAll(`#${HOST_ID}`)).toHaveLength(1));
    expect(document.querySelector(`#${HOST_ID}`)).toBe(host());
  });
});
