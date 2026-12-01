import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// Full-suite runs share CPU across jsdom workers; the 1s default is too tight for multi-step flows.
configure({ asyncUtilTimeout: 5000 });

if (!globalThis.crypto.subtle) Object.defineProperty(globalThis.crypto, "subtle", { value: webcrypto.subtle });

if (typeof window.matchMedia !== "function") {
  window.matchMedia = vi.fn((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(() => true),
  }));
}

afterEach(() => cleanup());
import { webcrypto } from "node:crypto";
