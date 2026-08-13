(() => {
  if (globalThis.__vadeSmartCaptureInstalled) return;
  globalThis.__vadeSmartCaptureInstalled = true;

  const HOST_ID = "vade-smart-capture-host";
  const MAX_SELECTION_LENGTH = 240;
  let host = null;
  let shadow = null;
  let current = null;
  let generation = 0;
  const themeMedia = window.matchMedia?.("(prefers-color-scheme: dark)");

  themeMedia?.addEventListener?.("change", () => {
    if (host && themeMode(current?.config?.themeMode) === "system") applyBubbleTheme("system");
  });

  document.addEventListener("mouseup", (event) => {
    if (isBubbleEvent(event)) return;
    setTimeout(() => void handleSelection(), 0);
  }, true);
  document.addEventListener("keyup", (event) => {
    if (!event.shiftKey && !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    setTimeout(() => void handleSelection(), 0);
  }, true);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hideBubble();
  }, true);
  window.addEventListener("scroll", hideBubble, { capture: true, passive: true });
  window.addEventListener("resize", hideBubble, { passive: true });

  async function handleSelection() {
    const snapshot = selectionSnapshot();
    if (!snapshot) {
      hideBubble();
      return;
    }
    const token = ++generation;
    current = snapshot;
    renderBubble(snapshot, { loading: true });
    try {
      const lookup = await send("smart.lookup", { text: snapshot.text });
      if (token !== generation || current?.text !== snapshot.text) return;
      current.config = lookup?.config || {};
      current.copy = lookup?.copy || {};
      if (current.config.saveContext !== false) current.context = extractContext(snapshot.range);
      current.existing = lookup?.item || null;
      current.authenticated = Boolean(lookup?.authenticated);
      renderBubble(current, { lookup });
    } catch {
      if (token !== generation) return;
      renderBubble(snapshot, { error: snapshot.copy?.unavailable || "Vade" });
    }
  }

  function selectionSnapshot() {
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
      rect: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height },
      context: null,
      config: null,
      existing: null,
      authenticated: false,
      copy: null
    };
  }

  function extractContext(range) {
    if (!range) return null;
    let node = range.commonAncestorContainer;
    if (node?.nodeType === Node.TEXT_NODE) node = node.parentElement;
    const container = node?.closest?.("p,li,blockquote,article,section,main,div") || node;
    const sentence = normalize(container?.innerText || "").slice(0, 8192);
    return {
      contextSentence: sentence || null,
      contextBefore: null,
      contextAfter: null,
      anchorData: { start_offset: range.startOffset, end_offset: range.endOffset }
    };
  }

  function renderBubble(snapshot, state = {}) {
    ensureBubble();
    applyBubbleTheme(snapshot.config?.themeMode);
    positionBubble(snapshot.rect);
    const root = shadow.querySelector(".shell");
    const ui = snapshot.copy || {};
    root.setAttribute("aria-label", ui.dialogA11y || "Vade");
    root.replaceChildren();

    const header = element("div", "header");
    const copy = element("div", "copy");
    const term = element("strong", "term", snapshot.text);
    const meta = element("div", "meta");
    copy.append(term, meta);
    header.append(copy);
    if (!state.loading) {
      const listen = button(ui.listen || "♪", "icon", ui.listen || "Vade");
      listen.addEventListener("click", () => speak(snapshot.text));
      header.append(listen);
    }

    const meaning = element("div", "meaning");
    const actions = element("div", "actions");
    const existing = snapshot.existing;

    if (state.loading) {
      meta.textContent = ui.checkingIndex || "…";
      meaning.textContent = ui.lookupPrivacy || "";
      actions.append(disabledButton(ui.checking || "…", "primary"));
    } else if (state.error) {
      meta.textContent = state.error;
      meaning.textContent = ui.contextMenuFallback || "";
      actions.append(button(ui.close || "×", "secondary", ui.close || "Vade"));
      actions.lastChild.addEventListener("click", hideBubble);
    } else if (!snapshot.authenticated) {
      meta.textContent = ui.signIn;
      meaning.textContent = ui.signInCopy;
      const open = button(ui.openVade, "primary", ui.openVade);
      open.addEventListener("click", () => void send("smart.open", {}));
      actions.append(open);
    } else if (existing) {
      meta.textContent = [existing.phonetic, humanState(existing.learningState, ui)].filter(Boolean).join(" · ") || ui.saved;
      meaning.textContent = existing.primaryMeaning || (existing.enrichmentStatus === "READY" ? ui.savedInVade : ui.meaningEnriching);
      actions.append(disabledButton(ui.saved, "saved"));
      const open = button(ui.open, "secondary", ui.openDetails);
      open.addEventListener("click", () => void send("smart.open", { id: existing.id }));
      actions.append(open);
    } else {
      meta.textContent = ui.readyToSave;
      meaning.textContent = ui.saveBackground;
      const save = button(ui.save, "primary", ui.saveSelection);
      save.addEventListener("click", () => void saveSelection(save, snapshot));
      actions.append(save);
    }

    root.append(header, meaning, actions);
    host.hidden = false;
  }

  async function saveSelection(saveButton, snapshot) {
    saveButton.disabled = true;
    saveButton.textContent = snapshot.copy?.saving || "…";
    const config = snapshot.config || {};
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
          anchorData: context?.anchorData || {}
        }
      });
      snapshot.existing = result?.item || null;
      snapshot.authenticated = true;
      renderBubble(snapshot, {});
      const meta = shadow.querySelector(".meta");
      if (result?.pending) meta.textContent = snapshot.copy?.savedLocalPending || "Vade";
      else if (!snapshot.existing) meta.textContent = snapshot.copy?.enrichmentQueued || "Vade";
    } catch (error) {
      saveButton.disabled = false;
      saveButton.textContent = snapshot.copy?.retrySave || "Vade";
      const meta = shadow.querySelector(".meta");
      if (meta) meta.textContent = String(error?.message || error);
    }
  }

  function ensureBubble() {
    if (host?.isConnected) return;
    host = document.createElement("div");
    host.id = HOST_ID;
    host.hidden = true;
    host.style.cssText = "position:fixed;z-index:2147483647;left:0;top:0;width:330px;max-width:calc(100vw - 16px);font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;";
    shadow = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = `
      :host{all:initial}.shell{box-sizing:border-box;display:grid;gap:10px;width:100%;padding:13px;border:1px solid rgba(132,140,160,.24);border-radius:15px;background:rgba(255,255,255,.98);color:#172033;box-shadow:0 18px 50px rgba(25,32,50,.22);backdrop-filter:blur(18px)}
      .header{display:flex;align-items:flex-start;gap:10px}.copy{min-width:0;flex:1;display:grid;gap:3px}.term{overflow-wrap:anywhere;font-size:16px;line-height:1.2;letter-spacing:-.02em}.meta{color:#697487;font-size:10px;line-height:1.35}.meaning{color:#4f5b6f;font-size:11px;line-height:1.45}.actions{display:flex;justify-content:flex-end;gap:7px}button{min-height:44px;border-radius:10px;padding:8px 12px;border:1px solid #e2e6ee;background:#fff;color:#273248;font:700 10px inherit;cursor:pointer}button.primary{border-color:#4f46e5;background:#4f46e5;color:#fff}button.saved{border-color:#ccebdc;background:#eaf9f2;color:#16855b}button.icon{min-width:52px;padding:7px 10px}button:disabled{cursor:default;opacity:.78}button:focus-visible{outline:3px solid rgba(99,91,255,.22);outline-offset:1px}
      :host([data-theme="dark"]){color-scheme:dark}:host([data-theme="light"]){color-scheme:light}:host([data-theme="dark"]) .shell{border-color:#343b49;background:rgba(23,26,34,.98);color:#f1f3f8;box-shadow:0 18px 50px rgba(0,0,0,.38)}:host([data-theme="dark"]) .meta,:host([data-theme="dark"]) .meaning{color:#a8b0c0}:host([data-theme="dark"]) button{border-color:#363d4a;background:#1c2029;color:#eef1f7}:host([data-theme="dark"]) button.primary{border-color:#756eff;background:#635bff}:host([data-theme="dark"]) .saved{background:#152820!important;color:#8dddbb!important;border-color:#235f49!important}
      @media(prefers-reduced-motion:reduce){*{transition:none!important}}
    `;
    const shell = document.createElement("div");
    shell.className = "shell";
    shell.setAttribute("role", "dialog");
    shell.setAttribute("aria-label", "Vade");
    shadow.append(style, shell);
    document.documentElement.append(host);
  }

  function applyBubbleTheme(value) {
    if (!host) return;
    const mode = themeMode(value);
    const resolved = mode === "system" ? (themeMedia?.matches ? "dark" : "light") : mode;
    host.dataset.theme = resolved;
  }

  function themeMode(value) {
    const mode = String(value || "").toLowerCase();
    return mode === "light" || mode === "dark" ? mode : "system";
  }

  function positionBubble(rect) {
    const width = 330;
    const margin = 8;
    const estimatedHeight = 150;
    const left = Math.min(Math.max(margin, rect.left + rect.width / 2 - width / 2), Math.max(margin, innerWidth - width - margin));
    const top = rect.top > estimatedHeight + margin ? rect.top - estimatedHeight - margin : Math.min(innerHeight - estimatedHeight - margin, rect.bottom + margin);
    host.style.left = `${Math.round(left)}px`;
    host.style.top = `${Math.max(margin, Math.round(top))}px`;
  }

  function hideBubble() {
    generation += 1;
    current = null;
    if (host) host.hidden = true;
  }

  function isBubbleEvent(event) {
    return Boolean(host && (event.target === host || host.contains(event.target)));
  }

  function isEditable(node) {
    const elementNode = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
    return Boolean(elementNode?.closest?.("input,textarea,[contenteditable='true'],[contenteditable='']"));
  }

  function element(tag, className, text = "") {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function button(text, className, label) {
    const node = element("button", className, text);
    node.type = "button";
    node.setAttribute("aria-label", label);
    return node;
  }

  function disabledButton(text, className) {
    const node = button(text, className, text);
    node.disabled = true;
    return node;
  }

  function speak(text) {
    if (!("speechSynthesis" in window)) return;
    speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    speechSynthesis.speak(utterance);
  }

  function humanState(value, ui = {}) {
    const state = String(value || "").toUpperCase();
    if (!state || state === "NEW") return ui.stateNew || "";
    if (state === "DUE") return ui.stateDue || "";
    if (state === "MATURE") return ui.stateMature || "";
    if (state === "DIFFICULT") return ui.stateDifficult || "";
    return ui.stateLearning || "";
  }

  function normalize(value) {
    return String(value ?? "").replace(/\s+/g, " ").trim();
  }

  function send(type, payload = {}) {
    return new Promise((resolve, reject) => chrome.runtime.sendMessage({ type, ...payload }, (response) => {
      if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
      if (!response?.ok) return reject(new Error(response?.error || "Vade"));
      resolve(response.data);
    }));
  }
})();
