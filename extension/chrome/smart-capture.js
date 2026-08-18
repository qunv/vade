(() => {
  const HOST_ID = "vade-smart-capture-host";
  const OWNER_ATTR = "data-vade-smart-capture-owner";
  const INSTANCE_TOKEN = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  globalThis.__vadeSmartCaptureController?.abort?.();
  globalThis.__vadeSmartCaptureHostGuard?.disconnect?.();
  const instanceController = new AbortController();
  globalThis.__vadeSmartCaptureController = instanceController;
  globalThis.__vadeSmartCaptureInstalled = INSTANCE_TOKEN;
  document.documentElement.setAttribute(OWNER_ATTR, INSTANCE_TOKEN);
  for (const staleHost of document.querySelectorAll(`#${HOST_ID}`)) staleHost.remove();
  const MAX_SELECTION_LENGTH = 240;
  const PREVIEW_DELAY_MS = 420;
  let host = null;
  let shadow = null;
  let current = null;
  let generation = 0;
  let pendingOutsideDismissalKey = "";
  const themeMedia = window.matchMedia?.("(prefers-color-scheme: dark)");
  const hostGuard = new MutationObserver((records) => {
    if (!ownsInstance()) {
      hostGuard.disconnect();
      return;
    }
    // The Vade host itself is attached directly to <html>. Watching every
    // mutation in the page subtree is unnecessarily expensive on live/news
    // pages, so only inspect newly added top-level subtrees for duplicate hosts.
    for (const record of records) {
      for (const added of record.addedNodes) removeDuplicateHosts(added);
    }
  });
  hostGuard.observe(document.documentElement, { childList: true });
  globalThis.__vadeSmartCaptureHostGuard = hostGuard;

  themeMedia?.addEventListener?.("change", () => {
    if (!ownsInstance()) return;
    if (host && themeMode(current?.config?.themeMode) === "system") applyBubbleTheme("system");
  }, { signal: instanceController.signal });

  const dismissOnOutsidePointer = (event) => {
    if (!ownsInstance() || !host || host.hidden || isBubbleEvent(event)) return;
    const snapshot = current || selectionSnapshot();
    pendingOutsideDismissalKey = snapshot ? selectionKey(snapshot) : "";
    hideBubble();
  };
  // Listen at window capture so host pages cannot swallow the outside gesture
  // with a document-level capture listener before Vade sees it (CNBC does this
  // for parts of its article interaction layer).
  window.addEventListener("pointerdown", dismissOnOutsidePointer, { capture: true, signal: instanceController.signal });
  window.addEventListener("mousedown", dismissOnOutsidePointer, { capture: true, signal: instanceController.signal });
  window.addEventListener("click", dismissOnOutsidePointer, { capture: true, signal: instanceController.signal });
  window.addEventListener("mouseup", (event) => {
    if (!ownsInstance()) return;
    if (isBubbleEvent(event)) return;
    if (pendingOutsideDismissalKey) {
      const snapshot = selectionSnapshot();
      const sameSelection = snapshot && selectionKey(snapshot) === pendingOutsideDismissalKey;
      pendingOutsideDismissalKey = "";
      if (!snapshot || sameSelection) return;
    }
    setTimeout(() => void handleSelection(), 0);
  }, { capture: true, signal: instanceController.signal });
  document.addEventListener("keyup", (event) => {
    if (!ownsInstance()) return;
    if (!event.shiftKey || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    setTimeout(() => void handleSelection({ focusDialog: true }), 0);
  }, { capture: true, signal: instanceController.signal });
  document.addEventListener("keydown", (event) => {
    if (!ownsInstance()) return;
    if (event.key === "Escape") dismissBubble();
  }, { capture: true, signal: instanceController.signal });
  window.addEventListener("scroll", () => { if (ownsInstance()) hideBubble(); }, { capture: true, passive: true, signal: instanceController.signal });
  window.addEventListener("resize", () => { if (ownsInstance()) hideBubble(); }, { passive: true, signal: instanceController.signal });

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
    try {
      const lookup = await send("smart.lookup", { text: snapshot.text });
      if (token !== generation || current?.text !== snapshot.text) return;
      current.config = lookup?.config || {};
      current.copy = lookup?.copy || {};
      if (current.config.saveContext !== false) current.context = extractContext(snapshot.range);
      current.existing = lookup?.item || null;
      current.authenticated = Boolean(lookup?.authenticated);
      current.needsMeaningPreview = Boolean(lookup?.needsMeaningPreview);
      const shouldPreviewMeaning = current.authenticated && (!current.existing || current.needsMeaningPreview);
      renderBubble(current, { previewLoading: shouldPreviewMeaning });
      if (!current.authenticated || !shouldPreviewMeaning) return;

      await delay(PREVIEW_DELAY_MS);
      if (token !== generation || current?.text !== snapshot.text) return;
      try {
        const preview = await send("smart.preview", {
          preview: {
            text: current.text,
            existingId: current.existing?.id || null,
            contextSentence: current.config.saveContext === false ? null : current.context?.contextSentence || null
          }
        });
        if (token !== generation || current?.text !== snapshot.text) return;
        current.preview = preview || { senses: [] };
        current.selectedSensePosition = Number(preview?.selectedPosition || preview?.senses?.[0]?.position || 0) || null;
        current.previewError = false;
        renderBubble(current, {});
      } catch {
        if (token !== generation || current?.text !== snapshot.text) return;
        current.previewError = true;
        renderBubble(current, { previewError: true });
      }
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
      copy: null,
      preview: null,
      selectedSensePosition: null,
      previewError: false,
      needsMeaningPreview: false
    };
  }

  function extractContext(range) {
    if (!range) return null;
    let node = range.commonAncestorContainer;
    if (node?.nodeType === Node.TEXT_NODE) node = node.parentElement;
    const container = node?.closest?.("p,li,blockquote,article,section,main,div") || node;
    const sentence = boundedText(container, 8192);
    return {
      contextSentence: sentence || null,
      contextBefore: null,
      contextAfter: null,
      anchorData: { start_offset: range.startOffset, end_offset: range.endOffset }
    };
  }

  function boundedText(container, maxLength) {
    if (!container || maxLength <= 0) return "";
    if (container.nodeType === Node.TEXT_NODE) return normalize(container.nodeValue || "").slice(0, maxLength);
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    const chunks = [];
    let length = 0;
    for (let textNode = walker.nextNode(); textNode && length < maxLength; textNode = walker.nextNode()) {
      const parent = textNode.parentElement;
      if (parent?.closest?.("script,style,noscript,template")) continue;
      const chunk = normalize(textNode.nodeValue || "");
      if (!chunk) continue;
      const remaining = maxLength - length;
      const value = chunk.slice(0, remaining);
      chunks.push(value);
      length += value.length + 1;
    }
    return normalize(chunks.join(" ")).slice(0, maxLength);
  }

  function removeDuplicateHosts(added) {
    if (!added || added === host) return;
    if (added.nodeType !== Node.ELEMENT_NODE) return;
    if (added.id === HOST_ID) {
      added.remove();
      return;
    }
    for (const candidate of added.querySelectorAll?.(`#${HOST_ID}`) || []) {
      if (candidate !== host) candidate.remove();
    }
  }

  function renderBubble(snapshot, state = {}) {
    if (!ownsInstance()) return;
    ensureBubble();
    applyBubbleTheme(snapshot.config?.themeMode);
    const root = shadow.querySelector(".shell");
    const ui = snapshot.copy || {};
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
    const previewSenses = Array.isArray(snapshot.preview?.senses) ? snapshot.preview.senses : [];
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
    let senseList = null;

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
      meta.textContent = ui.savedForPair || ui.saved;
      const translatedMeaning = previewSenses[0]?.meaningText || existing.primaryMeaning || "";
      if (translatedMeaning) {
        meaning.replaceChildren(element("strong", "saved-meaning", translatedMeaning));
        if (existing.phonetic) meaning.append(element("span", "saved-note", existing.phonetic));
      } else if (state.previewLoading) {
        const lookup = element("div", "lookup-row");
        lookup.append(element("span", "spinner"), element("span", "lookup-copy", ui.lookupMeaningCopy));
        meaning.replaceChildren(element("strong", "lookup-title", ui.lookingUpMeaning), lookup);
      } else {
        meaning.textContent = existing.enrichmentStatus === "READY" ? ui.savedInVade : ui.meaningEnriching;
      }
      actions.classList.add("existing-actions");
      actions.append(element("span", "saved-status", `✓ ${ui.saved}`));
      const open = button(`${ui.open} →`, "text-action", ui.openDetails);
      open.addEventListener("click", () => void send("smart.open", { id: existing.id }));
      actions.append(open);
    } else {
      meta.textContent = ui.readyToSave;
      if (previewSenses.length) {
        meaning.textContent = ui.chooseMeaning;
        senseList = renderSenseChoices(snapshot, previewSenses, ui);
      } else if (state.previewLoading) {
        const lookup = element("div", "lookup-row");
        lookup.append(element("span", "spinner"), element("span", "lookup-copy", ui.lookupMeaningCopy));
        meaning.replaceChildren(element("strong", "lookup-title", ui.lookingUpMeaning), lookup);
      } else if (state.previewError || snapshot.previewError) {
        meaning.textContent = ui.previewUnavailable;
      } else {
        meaning.textContent = ui.saveBackground;
      }
      const save = button(ui.save, "primary", ui.saveSelection);
      save.addEventListener("click", () => void saveSelection(save, snapshot));
      actions.append(save);
    }

    root.append(header, meaning);
    if (senseList) root.append(senseList);
    root.append(actions);
    host.style.visibility = "hidden";
    host.hidden = false;
    positionBubble(snapshot.rect, root.getBoundingClientRect().height || 180);
    host.style.visibility = "";
    if (snapshot.focusDialog && shadow.activeElement !== root) root.focus({ preventScroll: true });
  }

  async function saveSelection(saveButton, snapshot) {
    if (!ownsInstance()) return;
    generation += 1;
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
          anchorData: context?.anchorData || {},
          preferredSense: selectedPreferredSense(snapshot)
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

  function ownsInstance() {
    return document.documentElement.getAttribute(OWNER_ATTR) === INSTANCE_TOKEN;
  }

  function ensureBubble() {
    if (!ownsInstance()) return;
    if (host?.isConnected) return;
    host = document.createElement("div");
    host.id = HOST_ID;
    host.hidden = true;
    host.style.cssText = "position:fixed;z-index:2147483647;inset:0;width:auto;height:auto;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;";
    shadow = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = `
      :host{all:initial}:host([hidden]){display:none!important}.backdrop{position:fixed;inset:0;pointer-events:auto;background:transparent}.shell{position:fixed;box-sizing:border-box;display:grid;gap:10px;width:min(360px,calc(100vw - 16px));max-height:calc(100vh - 16px);overflow:auto;padding:12px;border:1px solid rgba(132,140,160,.24);border-radius:16px;background:rgba(255,255,255,.98);color:#172033;box-shadow:0 16px 44px rgba(25,32,50,.2);backdrop-filter:blur(18px);pointer-events:auto}
      .header{display:flex;align-items:flex-start;gap:8px}.copy{min-width:0;flex:1;display:grid;gap:4px;padding-top:2px}.header-actions{display:flex;gap:2px;flex:0 0 auto}.term{overflow-wrap:anywhere;font-size:17px;line-height:1.2;letter-spacing:-.02em}.meta{color:#697487;font-size:11px;line-height:1.35}.meaning{display:grid;gap:4px;color:#4f5b6f;font-size:12px;line-height:1.45}.saved-meaning{color:#273248;font-size:16px;line-height:1.35;font-weight:760}.saved-note{color:#788398;font-size:11px;line-height:1.3}.lookup-title{color:#273248;font-size:12px}.lookup-row{display:flex;align-items:center;gap:7px}.lookup-copy{color:#697487}.spinner{width:12px;height:12px;box-sizing:border-box;border:2px solid rgba(79,70,229,.18);border-top-color:#4f46e5;border-radius:50%;animation:vade-spin .8s linear infinite}.sense-list{display:grid;gap:6px}.sense-choice{box-sizing:border-box;display:grid;grid-template-columns:18px minmax(0,1fr);gap:9px;align-items:start;min-height:44px;padding:9px 10px;border:1px solid #e2e6ee;border-radius:11px;background:#fff;cursor:pointer;transition:border-color .16s ease,background-color .16s ease,box-shadow .16s ease}.sense-choice:hover{border-color:#c7c9ff;background:#f8f8ff}.sense-choice:has(input:checked){border-color:#8b86ff;background:#f3f2ff;box-shadow:0 0 0 2px rgba(79,70,229,.08)}.sense-choice input{width:16px;height:16px;margin:2px 0 0;accent-color:#4f46e5}.sense-copy{min-width:0;display:grid;gap:2px}.sense-top{display:flex;align-items:baseline;gap:7px;min-width:0}.sense-meaning{color:#273248;font-size:12px;font-weight:750;line-height:1.3}.sense-pos{color:#788398;font-size:10px}.recommended{margin-left:auto;color:#4f46e5;font-size:9px;font-weight:800;text-transform:uppercase;letter-spacing:.04em}.sense-definition{display:-webkit-box;overflow:hidden;color:#697487;font-size:10px;line-height:1.35;-webkit-box-orient:vertical;-webkit-line-clamp:2}.actions{display:flex;justify-content:flex-end;gap:7px;padding-top:2px}.existing-actions{align-items:center;justify-content:space-between;border-top:1px solid #edf0f5;padding-top:8px}.saved-status{color:#21865f;font-size:11px;font-weight:750}.text-action{min-height:44px!important;padding:4px 6px!important;border-color:transparent!important;background:transparent!important;color:#4f46e5!important}.text-action:hover{background:#f5f4ff!important;color:#4338ca!important}button{min-height:44px;border-radius:10px;padding:8px 13px;border:1px solid #e2e6ee;background:#fff;color:#273248;font-family:inherit;font-size:12px;font-weight:750;line-height:1.2;cursor:pointer}button.primary{border-color:#4f46e5;background:#4f46e5;color:#fff}button.primary:hover:not(:disabled){background:#4338ca}button.saved{border-color:#ccebdc;background:#eaf9f2;color:#16855b}button.icon{display:grid;place-items:center;width:44px;min-width:44px;min-height:44px;height:44px;padding:0;border-color:transparent;background:transparent;color:#697487}button.icon:hover{background:#f3f4f7;color:#273248}button.icon svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}button:disabled{cursor:default;opacity:.78}button:focus-visible,.sense-choice:focus-within{outline:3px solid rgba(99,91,255,.22);outline-offset:1px}@keyframes vade-spin{to{transform:rotate(360deg)}}
      :host([data-theme="dark"]){color-scheme:dark}:host([data-theme="light"]){color-scheme:light}:host([data-theme="dark"]) .shell{border-color:#343b49;background:rgba(23,26,34,.98);color:#f1f3f8;box-shadow:0 18px 50px rgba(0,0,0,.38)}:host([data-theme="dark"]) .meta,:host([data-theme="dark"]) .meaning,:host([data-theme="dark"]) .lookup-copy,:host([data-theme="dark"]) .sense-definition,:host([data-theme="dark"]) .sense-pos{color:#a8b0c0}:host([data-theme="dark"]) .lookup-title,:host([data-theme="dark"]) .sense-meaning,:host([data-theme="dark"]) .saved-meaning{color:#eef1f7}:host([data-theme="dark"]) .saved-note{color:#a8b0c0}:host([data-theme="dark"]) .existing-actions{border-top-color:#323844}:host([data-theme="dark"]) .saved-status{color:#8dddbb}:host([data-theme="dark"]) .text-action{color:#a9a5ff!important}:host([data-theme="dark"]) .text-action:hover{background:#282642!important;color:#c5c2ff!important}:host([data-theme="dark"]) .spinner{border-color:rgba(117,110,255,.2);border-top-color:#a9a5ff}:host([data-theme="dark"]) .sense-choice{border-color:#363d4a;background:#1c2029}:host([data-theme="dark"]) .sense-choice:hover{border-color:#514b83;background:#232536}:host([data-theme="dark"]) .sense-choice:has(input:checked){border-color:#756eff;background:#282642;box-shadow:0 0 0 2px rgba(117,110,255,.12)}:host([data-theme="dark"]) .recommended{color:#a9a5ff}:host([data-theme="dark"]) button{border-color:#363d4a;background:#1c2029;color:#eef1f7}:host([data-theme="dark"]) button.primary{border-color:#756eff;background:#635bff}:host([data-theme="dark"]) button.primary:hover:not(:disabled){background:#756eff}:host([data-theme="dark"]) button.icon{border-color:transparent;background:transparent;color:#a8b0c0}:host([data-theme="dark"]) button.icon:hover{background:#252a34;color:#eef1f7}:host([data-theme="dark"]) .saved{background:#152820!important;color:#8dddbb!important;border-color:#235f49!important}
      @media(prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
    `;
    const backdrop = document.createElement("div");
    backdrop.className = "backdrop";
    backdrop.setAttribute("aria-hidden", "true");
    backdrop.addEventListener("pointerdown", (event) => {
      // Prevent the page from consuming the same gesture, but remember the
      // active selection before hiding. Because preventDefault() can preserve
      // the browser selection (notably on CNBC), the following mouseup would
      // otherwise treat that same selection as new and immediately reopen the
      // bubble.
      const snapshot = current || selectionSnapshot();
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
    shadow.append(style, backdrop, shell);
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

  function positionBubble(rect, measuredHeight = 180) {
    const width = Math.min(360, Math.max(0, innerWidth - 16));
    const margin = 8;
    const height = Math.min(Math.max(80, measuredHeight), Math.max(80, innerHeight - margin * 2));
    const left = Math.min(Math.max(margin, rect.left + rect.width / 2 - width / 2), Math.max(margin, innerWidth - width - margin));
    const top = rect.top > height + margin ? rect.top - height - margin : Math.min(innerHeight - height - margin, rect.bottom + margin);
    const shell = shadow?.querySelector(".shell");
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
    const target = current?.focusReturnTarget || null;
    hideBubble();
    if (target?.isConnected && typeof target.focus === "function") target.focus({ preventScroll: true });
  }

  function focusReturnTarget(candidate) {
    if (!(candidate instanceof HTMLElement)) return null;
    if (candidate === document.body || candidate === document.documentElement || candidate === host) return null;
    return candidate;
  }

  function selectionKey(snapshot) {
    const rect = snapshot?.rect || {};
    return [
      normalize(snapshot?.text),
      Math.round(Number(rect.left || 0)),
      Math.round(Number(rect.top || 0)),
      Math.round(Number(rect.width || 0)),
      Math.round(Number(rect.height || 0))
    ].join("|");
  }

  function isBubbleEvent(event) {
    if (!host || !shadow) return false;
    const shell = shadow.querySelector(".shell");
    if (!shell) return false;
    const path = typeof event?.composedPath === "function" ? event.composedPath() : [];
    return path.includes(shell);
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

  function iconButton(name, label) {
    const node = button("", "icon", label);
    node.title = label;
    node.append(icon(name));
    return node;
  }

  function icon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const paths = name === "volume"
      ? ["M11 5 6.5 8.5H3v7h3.5L11 19V5Z", "M15 9a4 4 0 0 1 0 6", "M17.5 6.5a7.5 7.5 0 0 1 0 11"]
      : ["M6 6l12 12", "M18 6 6 18"];
    for (const d of paths) {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", d);
      svg.append(path);
    }
    return svg;
  }

  function disabledButton(text, className) {
    const node = button(text, className, text);
    node.disabled = true;
    return node;
  }

  function renderSenseChoices(snapshot, senses, ui) {
    const list = element("div", "sense-list");
    list.setAttribute("role", "radiogroup");
    list.setAttribute("aria-label", ui.chooseMeaning);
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

  function selectedPreferredSense(snapshot) {
    const senses = Array.isArray(snapshot.preview?.senses) ? snapshot.preview.senses : [];
    const selected = senses.find((sense) => Number(sense.position) === Number(snapshot.selectedSensePosition)) || senses[0] || null;
    return selected?.preferredSense || null;
  }

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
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
