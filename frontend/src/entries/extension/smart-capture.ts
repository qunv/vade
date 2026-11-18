import { normalizeSelection } from "../../core/text";

// P0 placeholder. Built as a single IIFE because MV3 content scripts cannot be ES
// modules; the core import proves shared code is inlined rather than imported.
document.addEventListener("mouseup", () => {
  const text = normalizeSelection(window.getSelection()?.toString() ?? "");
  document.documentElement.dataset.vadeSelection = text ? "present" : "empty";
});
