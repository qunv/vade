import { getI18n } from "./i18n.js";

export class ExtensionUpdateRequiredError extends Error {
  constructor() {
    super(getI18n().t("errors.extensionUpdateRequired"));
    this.name = "ExtensionUpdateRequiredError";
    this.code = "EXTENSION_UPDATE_REQUIRED";
  }
}

export function sendExtensionMessage(type, payload = {}, { runtime = chrome.runtime, onUpdateRequired = () => {} } = {}) {
  return new Promise((resolve, reject) => {
    const fail = (message) => {
      if (message === "Unsupported extension message" || message.includes("Extension context invalidated")) {
        const error = new ExtensionUpdateRequiredError();
        onUpdateRequired(error);
        reject(error);
        return;
      }
      reject(new Error(message));
    };
    try {
      runtime.sendMessage({ type, ...payload }, (response) => {
        if (runtime.lastError) return fail(runtime.lastError.message);
        if (!response?.ok) return fail(response?.error || "Extension request failed");
        resolve(response.data);
      });
    } catch (error) {
      fail(error.message || String(error));
    }
  });
}

export function initializeExtensionReload(notice, runtime = chrome.runtime) {
  const button = notice.querySelector("button");
  button.addEventListener("click", () => {
    // A reload must never save or replay the password from a failed request.
    for (const input of document.querySelectorAll('input[type="password"]')) input.value = "";
    button.disabled = true;
    try {
      runtime.reload();
    } catch {
      notice.querySelector("p").textContent = getI18n().t("errors.extensionReloadManually");
      button.disabled = false;
    }
  });
  return () => {
    notice.hidden = false;
    notice.scrollIntoView({ block: "nearest" });
    // The pending action re-enables popup buttons in its finally block.
    requestAnimationFrame(() => {
      if (button.isConnected && !button.disabled) button.focus({ preventScroll: true });
    });
  };
}
