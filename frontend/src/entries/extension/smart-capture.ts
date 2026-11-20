import { installSmartCapture } from "../../platform/extension/smart-capture/content";

// Built as a single IIFE (see vite.config.ts, mode extension-content): MV3 content scripts cannot be ES modules.
installSmartCapture(chrome.runtime);
