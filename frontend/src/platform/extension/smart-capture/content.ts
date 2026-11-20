// Smart Capture selection bubble (content script). Plain DOM inside a shadow root, no React: it is
// injected into arbitrary web pages and must stay small. Ported from extension/chrome/smart-capture.js.
// Only type imports from core: the content script bundle is one IIFE and must not drag in the worker graph.
import type {
  SmartCaptureCopy,
  SmartIndexItem,
  SmartSense,
  SmartSensePreview,
} from "../../../core/capture/smart-capture";
import type {
  ExtensionEnvelope,
  ExtensionMessageType,
  ExtensionRequest,
  ExtensionResponse,
  SmartLookupResult,
} from "../../../core/extension/messages";
import { BUBBLE_CSS } from "./styles";

export const HOST_ID = "vade-smart-capture-host";
const OWNER_ATTR = "data-vade-smart-capture-owner";
const MAX_SELECTION_LENGTH = 240;
const PREVIEW_DELAY_MS = 420;

export interface SmartCaptureRuntime {
  sendMessage(message: unknown): Promise<unknown>;
}

/** Instance hooks shared through the isolated world so a re-injection (or a vanilla build) takes over. */
interface InstanceGlobals {
  __vadeSmartCaptureController?: AbortController;
  __vadeSmartCaptureHostGuard?: MutationObserver;
  __vadeSmartCaptureInstalled?: string;
}

interface Rect {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

interface SelectionContext {
  contextSentence: string | null;
  contextBefore: string | null;
  contextAfter: string | null;
  anchorData: Record<string, unknown>;
}

type Copy = Partial<SmartCaptureCopy>;

interface Snapshot {
  text: string;
  range: Range;
  rect: Rect;
  context: SelectionContext | null;
  config: Partial<SmartLookupResult["config"]> | null;
  existing: SmartIndexItem | null;
  authenticated: boolean;
  copy: Copy | null;
  preview: Partial<SmartSensePreview> | null;
  selectedSensePosition: number | null;
  previewError: boolean;
  needsMeaningPreview: boolean;
  focusDialog?: boolean;
  focusReturnTarget?: HTMLElement | null;
}

interface RenderState {
  loading?: boolean;
  error?: string;
  previewLoading?: boolean;
  previewError?: boolean;
}

const normalize = (value: unknown) =>
  String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function themeMode(value: unknown): "light" | "dark" | "system" {
  const mode = String(value || "").toLowerCase();
  return mode === "light" || mode === "dark" ? mode : "system";
}

function isEditable(node: Node | null): boolean {
  const elementNode = node?.nodeType === Node.ELEMENT_NODE ? (node as Element) : (node?.parentElement ?? null);
  return Boolean(elementNode?.closest("input,textarea,[contenteditable='true'],[contenteditable='']"));
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text = "",
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(text: string, className: string, label: string): HTMLButtonElement {
  const node = element("button", className, text);
  node.type = "button";
  node.setAttribute("aria-label", label);
  return node;
}

function icon(name: "volume" | "close"): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const paths =
    name === "volume"
      ? ["M11 5 6.5 8.5H3v7h3.5L11 19V5Z", "M15 9a4 4 0 0 1 0 6", "M17.5 6.5a7.5 7.5 0 0 1 0 11"]
      : ["M6 6l12 12", "M18 6 6 18"];
  for (const d of paths) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

function iconButton(name: "volume" | "close", label: string): HTMLButtonElement {
  const node = button("", "icon", label);
  node.title = label;
  node.append(icon(name));
  return node;
}

function disabledButton(text: string, className: string): HTMLButtonElement {
  const node = button(text, className, text);
  node.disabled = true;
  return node;
}

function boundedText(container: Node | null, maxLength: number): string {
  if (!container || maxLength <= 0) return "";
  if (container.nodeType === Node.TEXT_NODE) return normalize(container.nodeValue).slice(0, maxLength);
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const chunks: string[] = [];
  let length = 0;
  for (let textNode = walker.nextNode(); textNode && length < maxLength; textNode = walker.nextNode()) {
    if (textNode.parentElement?.closest("script,style,noscript,template")) continue;
    const chunk = normalize(textNode.nodeValue);
    if (!chunk) continue;
    const value = chunk.slice(0, maxLength - length);
    chunks.push(value);
    length += value.length + 1;
  }
  return normalize(chunks.join(" ")).slice(0, maxLength);
}

function extractContext(range: Range): SelectionContext {
  let node: Node | null = range.commonAncestorContainer;
  if (node.nodeType === Node.TEXT_NODE) node = node.parentElement;
  const container = (node instanceof Element ? node.closest("p,li,blockquote,article,section,main,div") : null) ?? node;
  const sentence = boundedText(container, 8192);
  return {
    contextSentence: sentence || null,
    contextBefore: null,
    contextAfter: null,
    anchorData: { start_offset: range.startOffset, end_offset: range.endOffset },
  };
}

function speak(text: string) {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-US";
  speechSynthesis.speak(utterance);
}

/** Installs the bubble in this page and returns a function that removes it again. */
export function installSmartCapture(runtime: SmartCaptureRuntime): () => void {
  const globals = globalThis as unknown as InstanceGlobals;
  const instanceToken = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  globals.__vadeSmartCaptureController?.abort();
  globals.__vadeSmartCaptureHostGuard?.disconnect();
  const instanceController = new AbortController();
  const { signal } = instanceController;
  globals.__vadeSmartCaptureController = instanceController;
  globals.__vadeSmartCaptureInstalled = instanceToken;
  document.documentElement.setAttribute(OWNER_ATTR, instanceToken);
  for (const staleHost of document.querySelectorAll(`#${HOST_ID}`)) staleHost.remove();

  let host: HTMLElement | null = null;
  let shadow: ShadowRoot | null = null;
  let current: Snapshot | null = null;
  let generation = 0;
  let pendingOutsideDismissalKey = "";
  const themeMedia = window.matchMedia?.("(prefers-color-scheme: dark)");

  const ownsInstance = () => document.documentElement.getAttribute(OWNER_ATTR) === instanceToken;

  async function send<T extends ExtensionMessageType>(
    type: T,
    payload: ExtensionRequest<T>,
  ): Promise<ExtensionResponse<T>> {
    const envelope: ExtensionEnvelope<T> = { type, payload };
    const reply = (await runtime.sendMessage(envelope)) as
      { ok: true; data: ExtensionResponse<T> } | { ok: false; error?: { serverMessage?: string } } | undefined;
    if (!reply?.ok) throw new Error((reply && !reply.ok && reply.error?.serverMessage) || "Vade");
    return reply.data;
  }

  const hostGuard = new MutationObserver((records) => {
    if (!ownsInstance()) {
      hostGuard.disconnect();
      return;
    }
    // The host is attached directly to <html>; watching the page subtree is too expensive on live pages,
    // so only newly added top-level subtrees are inspected for duplicate hosts.
    for (const record of records) for (const added of record.addedNodes) removeDuplicateHosts(added);
  });
  hostGuard.observe(document.documentElement, { childList: true });
  globals.__vadeSmartCaptureHostGuard = hostGuard;

  themeMedia?.addEventListener?.(
    "change",
    () => {
      if (!ownsInstance()) return;
      if (host && themeMode(current?.config?.themeMode) === "system") applyBubbleTheme("system");
    },
    { signal },
  );

  const dismissOnOutsidePointer = (event: Event) => {
    if (!ownsInstance() || !host || host.hidden || isBubbleEvent(event)) return;
    const snapshot = current ?? selectionSnapshot();
    pendingOutsideDismissalKey = snapshot ? selectionKey(snapshot) : "";
    hideBubble();
  };
  // Listen at window capture so host pages cannot swallow the outside gesture with a document-level
  // capture listener before Vade sees it (CNBC does this for parts of its article interaction layer).
  window.addEventListener("pointerdown", dismissOnOutsidePointer, { capture: true, signal });
  window.addEventListener("mousedown", dismissOnOutsidePointer, { capture: true, signal });
  window.addEventListener("click", dismissOnOutsidePointer, { capture: true, signal });
  window.addEventListener(
    "mouseup",
    (event) => {
      if (!ownsInstance() || isBubbleEvent(event)) return;
      if (pendingOutsideDismissalKey) {
        const snapshot = selectionSnapshot();
        const sameSelection = snapshot && selectionKey(snapshot) === pendingOutsideDismissalKey;
        pendingOutsideDismissalKey = "";
        if (!snapshot || sameSelection) return;
      }
      setTimeout(() => void handleSelection(), 0);
    },
    { capture: true, signal },
  );
  document.addEventListener(
    "keyup",
    (event) => {
      if (!ownsInstance()) return;
      if (!event.shiftKey || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      setTimeout(() => void handleSelection({ focusDialog: true }), 0);
    },
    { capture: true, signal },
  );
  document.addEventListener(
    "keydown",
    (event) => {
      if (!ownsInstance()) return;
      if (event.key === "Escape") dismissBubble();
    },
    { capture: true, signal },
  );
  window.addEventListener(
    "scroll",
    () => {
      if (ownsInstance()) hideBubble();
    },
    { capture: true, passive: true, signal },
  );
  window.addEventListener(
    "resize",
    () => {
      if (ownsInstance()) hideBubble();
    },
    { passive: true, signal },
  );

  async function handleSelection({ focusDialog = false } = {}) {
    if (!ownsInstance()) return;
    const snapshot = selectionSnapshot();
    if (!snapshot) {
      hideBubble();
      return;
    }
    snapshot.focusDialog = focusDialog;
    snapshot.focusReturnTarget = focusDialog ? focusReturnTarget(document.activeElement) : null;
    const token = ++generation;
    current = snapshot;
    renderBubble(snapshot, { loading: true });
    const stale = () => token !== generation || current?.text !== snapshot.text;
    try {
      const lookup = await send("smart.lookup", { text: snapshot.text });
      if (stale() || !current) return;
      const state = current;
      state.config = lookup?.config ?? {};
      state.copy = lookup?.copy ?? {};
      if (state.config.saveContext !== false) state.context = extractContext(snapshot.range);
      state.existing = lookup?.item ?? null;
      state.authenticated = Boolean(lookup?.authenticated);
      state.needsMeaningPreview = Boolean(lookup?.needsMeaningPreview);
      const shouldPreviewMeaning = state.authenticated && (!state.existing || state.needsMeaningPreview);
      renderBubble(state, { previewLoading: shouldPreviewMeaning });
      if (!state.authenticated || !shouldPreviewMeaning) return;

      await delay(PREVIEW_DELAY_MS);
      if (stale()) return;
      try {
        const preview = await send("smart.preview", {
          preview: {
            text: state.text,
            existingId: state.existing?.id ?? null,
            contextSentence: state.config.saveContext === false ? null : (state.context?.contextSentence ?? null),
          },
        });
        if (stale()) return;
        state.preview = preview ?? { senses: [] };
        state.selectedSensePosition = Number(preview?.selectedPosition || preview?.senses?.[0]?.position || 0) || null;
        state.previewError = false;
        renderBubble(state, {});
      } catch {
        if (stale()) return;
        state.previewError = true;
        renderBubble(state, { previewError: true });
      }
    } catch {
      if (token !== generation) return;
      renderBubble(snapshot, { error: snapshot.copy?.unavailable || "Vade" });
    }
  }

  function selectionSnapshot(): Snapshot | null {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
    if (isEditable(selection.anchorNode) || isEditable(selection.focusNode)) return null;
    const text = normalize(selection.toString());
    if (!text || text.length > MAX_SELECTION_LENGTH) return null;
    const range = selection.getRangeAt(0).cloneRange();
    const rect = range.getBoundingClientRect();
    if (!rect || (!rect.width && !rect.height)) return null;
    return {
      text,
      range,
      rect: {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      },
      context: null,
      config: null,
      existing: null,
      authenticated: false,
      copy: null,
      preview: null,
      selectedSensePosition: null,
      previewError: false,
      needsMeaningPreview: false,
    };
  }

  function removeDuplicateHosts(added: Node) {
    if (!added || added === host) return;
    if (added.nodeType !== Node.ELEMENT_NODE) return;
    const node = added as Element;
    if (node.id === HOST_ID) {
      node.remove();
      return;
    }
    for (const candidate of node.querySelectorAll(`#${HOST_ID}`)) if (candidate !== host) candidate.remove();
  }

  function renderBubble(snapshot: Snapshot, state: RenderState = {}) {
    if (!ownsInstance()) return;
    const mounted = ensureBubble();
    if (!mounted) return;
    const { host: bubbleHost, shadow: bubbleShadow } = mounted;
    applyBubbleTheme(snapshot.config?.themeMode);
    const root = bubbleShadow.querySelector<HTMLElement>(".shell");
    if (!root) return;
    const ui: Copy = snapshot.copy ?? {};
    root.setAttribute("aria-label", ui.dialogA11y || "Vade");
    root.replaceChildren();

    const header = element("div", "header");
    const copy = element("div", "copy");
    const term = element("strong", "term", snapshot.text);
    const meta = element("div", "meta");
    meta.setAttribute("role", "status");
    meta.setAttribute("aria-live", "polite");
    copy.append(term, meta);
    header.append(copy);
    const headerActions = element("div", "header-actions");
    if (!state.loading) {
      const listen = iconButton("volume", ui.listen || "Vade");
      listen.addEventListener("click", () => speak(snapshot.text));
      headerActions.append(listen);
    }
    const close = iconButton("close", ui.close || "Vade");
    close.addEventListener("click", dismissBubble);
    headerActions.append(close);
    header.append(headerActions);

    const meaning = element("div", "meaning");
    const actions = element("div", "actions");
    const existing = snapshot.existing;
    const previewSenses: readonly SmartSense[] = Array.isArray(snapshot.preview?.senses) ? snapshot.preview.senses : [];
    root.dataset.state = state.loading
      ? "checking"
      : state.error
        ? "error"
        : !snapshot.authenticated
          ? "signin"
          : existing
            ? "saved"
            : previewSenses.length
              ? "preview-ready"
              : state.previewLoading
                ? "preview-loading"
                : state.previewError || snapshot.previewError
                  ? "preview-unavailable"
                  : "ready";
    let senseList: HTMLElement | null = null;

    const lookupRow = () => {
      const lookup = element("div", "lookup-row");
      lookup.append(element("span", "spinner"), element("span", "lookup-copy", ui.lookupMeaningCopy));
      meaning.replaceChildren(element("strong", "lookup-title", ui.lookingUpMeaning), lookup);
    };

    if (state.loading) {
      meta.textContent = ui.checkingIndex || "…";
      meaning.textContent = ui.lookupPrivacy || "";
      actions.append(disabledButton(ui.checking || "…", "primary"));
    } else if (state.error) {
      meta.textContent = state.error;
      meaning.textContent = ui.contextMenuFallback || "";
      const dismiss = button(ui.close || "×", "secondary", ui.close || "Vade");
      dismiss.addEventListener("click", hideBubble);
      actions.append(dismiss);
    } else if (!snapshot.authenticated) {
      meta.textContent = ui.signIn ?? "";
      meaning.textContent = ui.signInCopy ?? "";
      const open = button(ui.openVade ?? "", "primary", ui.openVade ?? "");
      open.addEventListener("click", () => void send("smart.open", {}).catch(() => undefined));
      actions.append(open);
    } else if (existing) {
      meta.textContent = ui.savedForPair || ui.saved || "";
      const translatedMeaning = previewSenses[0]?.meaningText || existing.primaryMeaning || "";
      if (translatedMeaning) {
        meaning.replaceChildren(element("strong", "saved-meaning", translatedMeaning));
        if (existing.phonetic) meaning.append(element("span", "saved-note", existing.phonetic));
      } else if (state.previewLoading) {
        lookupRow();
      } else {
        meaning.textContent = (existing.enrichmentStatus === "READY" ? ui.savedInVade : ui.meaningEnriching) ?? "";
      }
      actions.classList.add("existing-actions");
      actions.append(element("span", "saved-status", `✓ ${ui.saved ?? ""}`));
      const open = button(`${ui.open ?? ""} →`, "text-action", ui.openDetails ?? "");
      open.addEventListener("click", () => void send("smart.open", { id: existing.id }).catch(() => undefined));
      actions.append(open);
    } else {
      meta.textContent = ui.readyToSave ?? "";
      if (previewSenses.length) {
        meaning.textContent = ui.chooseMeaning ?? "";
        senseList = renderSenseChoices(snapshot, previewSenses, ui);
      } else if (state.previewLoading) {
        lookupRow();
      } else if (state.previewError || snapshot.previewError) {
        meaning.textContent = ui.previewUnavailable ?? "";
      } else {
        meaning.textContent = ui.saveBackground ?? "";
      }
      const save = button(ui.save ?? "", "primary", ui.saveSelection ?? "");
      save.addEventListener("click", () => void saveSelection(save, snapshot));
      actions.append(save);
    }

    root.append(header, meaning);
    if (senseList) root.append(senseList);
    root.append(actions);
    bubbleHost.style.visibility = "hidden";
    bubbleHost.hidden = false;
    positionBubble(snapshot.rect, root.getBoundingClientRect().height || 180);
    bubbleHost.style.visibility = "";
    if (snapshot.focusDialog && bubbleShadow.activeElement !== root) root.focus({ preventScroll: true });
  }

  async function saveSelection(saveButton: HTMLButtonElement, snapshot: Snapshot) {
    if (!ownsInstance()) return;
    generation += 1;
    saveButton.disabled = true;
    saveButton.textContent = snapshot.copy?.saving || "…";
    const config = snapshot.config ?? {};
    const context = config.saveContext === false ? null : snapshot.context;
    try {
      const result = await send("smart.capture", {
        capture: {
          text: snapshot.text,
          pageUrl: config.savePageUrl === false ? null : location.href,
          pageTitle: config.savePageTitle === false ? null : document.title,
          contextSentence: context?.contextSentence || null,
          contextBefore: context?.contextBefore || null,
          contextAfter: context?.contextAfter || null,
          anchorData: context?.anchorData ?? {},
          preferredSense: selectedPreferredSense(snapshot),
        },
      });
      snapshot.existing = result?.item ?? null;
      snapshot.authenticated = true;
      renderBubble(snapshot, {});
      const meta = shadow?.querySelector(".meta");
      if (meta) {
        if (result?.pending) meta.textContent = snapshot.copy?.savedLocalPending || "Vade";
        else if (!snapshot.existing) meta.textContent = snapshot.copy?.enrichmentQueued || "Vade";
      }
    } catch (error) {
      saveButton.disabled = false;
      saveButton.textContent = snapshot.copy?.retrySave || "Vade";
      const meta = shadow?.querySelector(".meta");
      if (meta) meta.textContent = error instanceof Error ? error.message : "Vade";
    }
  }

  function ensureBubble(): { host: HTMLElement; shadow: ShadowRoot } | null {
    if (!ownsInstance()) return null;
    if (host?.isConnected && shadow) return { host, shadow };
    const nextHost = document.createElement("div");
    nextHost.id = HOST_ID;
    nextHost.hidden = true;
    nextHost.style.cssText =
      "position:fixed;z-index:2147483647;inset:0;width:auto;height:auto;font:16px/1.5 system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;";
    const nextShadow = nextHost.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = BUBBLE_CSS;
    const backdrop = document.createElement("div");
    backdrop.className = "backdrop";
    backdrop.setAttribute("aria-hidden", "true");
    backdrop.addEventListener("pointerdown", (event) => {
      // Prevent the page from consuming the same gesture, but remember the active selection before hiding:
      // preventDefault() can preserve the browser selection (notably on CNBC), and the following mouseup
      // would otherwise treat that same selection as new and immediately reopen the bubble.
      const snapshot = current ?? selectionSnapshot();
      pendingOutsideDismissalKey = snapshot ? selectionKey(snapshot) : "";
      event.preventDefault();
      event.stopPropagation();
      hideBubble();
    });
    const shell = document.createElement("div");
    shell.className = "shell";
    shell.setAttribute("role", "dialog");
    shell.setAttribute("aria-label", "Vade");
    shell.tabIndex = -1;
    nextShadow.append(style, backdrop, shell);
    document.documentElement.append(nextHost);
    host = nextHost;
    shadow = nextShadow;
    return { host: nextHost, shadow: nextShadow };
  }

  function applyBubbleTheme(value: unknown) {
    if (!host) return;
    const mode = themeMode(value);
    host.dataset.theme = mode === "system" ? (themeMedia?.matches ? "dark" : "light") : mode;
  }

  function positionBubble(rect: Rect, measuredHeight = 180) {
    const width = Math.min(360, Math.max(0, innerWidth - 16));
    const margin = 8;
    const height = Math.min(Math.max(80, measuredHeight), Math.max(80, innerHeight - margin * 2));
    const left = Math.min(
      Math.max(margin, rect.left + rect.width / 2 - width / 2),
      Math.max(margin, innerWidth - width - margin),
    );
    const top =
      rect.top > height + margin
        ? rect.top - height - margin
        : Math.min(innerHeight - height - margin, rect.bottom + margin);
    const shell = shadow?.querySelector<HTMLElement>(".shell");
    if (!shell) return;
    shell.style.left = `${Math.round(left)}px`;
    shell.style.top = `${Math.max(margin, Math.round(top))}px`;
  }

  function hideBubble() {
    generation += 1;
    current = null;
    if (host) host.hidden = true;
  }

  function dismissBubble() {
    const target = current?.focusReturnTarget ?? null;
    hideBubble();
    if (target?.isConnected && typeof target.focus === "function") target.focus({ preventScroll: true });
  }

  function focusReturnTarget(candidate: Element | null): HTMLElement | null {
    if (!(candidate instanceof HTMLElement)) return null;
    if (candidate === document.body || candidate === document.documentElement || candidate === host) return null;
    return candidate;
  }

  function selectionKey(snapshot: Snapshot): string {
    const { rect } = snapshot;
    return [
      normalize(snapshot.text),
      Math.round(Number(rect.left || 0)),
      Math.round(Number(rect.top || 0)),
      Math.round(Number(rect.width || 0)),
      Math.round(Number(rect.height || 0)),
    ].join("|");
  }

  function isBubbleEvent(event: Event): boolean {
    const shell = shadow?.querySelector(".shell");
    if (!host || !shell) return false;
    return event.composedPath().includes(shell);
  }

  function renderSenseChoices(snapshot: Snapshot, senses: readonly SmartSense[], ui: Copy): HTMLElement {
    const list = element("div", "sense-list");
    list.setAttribute("role", "radiogroup");
    list.setAttribute("aria-label", ui.chooseMeaning ?? "");
    for (const sense of senses) {
      const choice = element("label", "sense-choice");
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "vade-smart-sense";
      radio.value = String(sense.position);
      radio.checked = Number(snapshot.selectedSensePosition) === Number(sense.position);
      radio.addEventListener("change", () => {
        if (radio.checked) snapshot.selectedSensePosition = Number(sense.position);
      });
      const copy = element("span", "sense-copy");
      const top = element("span", "sense-top");
      top.append(element("strong", "sense-meaning", sense.meaningText));
      if (sense.partOfSpeech) top.append(element("span", "sense-pos", sense.partOfSpeech));
      if (sense.recommended) top.append(element("span", "recommended", ui.recommended));
      copy.append(top);
      const definition = sense.definitionEn || sense.definitionText;
      if (definition) copy.append(element("span", "sense-definition", definition));
      choice.append(radio, copy);
      list.append(choice);
    }
    return list;
  }

  function selectedPreferredSense(snapshot: Snapshot) {
    const senses: readonly SmartSense[] = Array.isArray(snapshot.preview?.senses) ? snapshot.preview.senses : [];
    const selected =
      senses.find((sense) => Number(sense.position) === Number(snapshot.selectedSensePosition)) ?? senses[0] ?? null;
    return selected?.preferredSense ?? null;
  }

  return () => {
    instanceController.abort();
    hostGuard.disconnect();
    host?.remove();
    if (document.documentElement.getAttribute(OWNER_ATTR) === instanceToken) {
      document.documentElement.removeAttribute(OWNER_ATTR);
    }
  };
}
