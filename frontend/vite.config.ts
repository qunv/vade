import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// One Vite config, several modes:
//   web               → dist/web           (served by the Go API, same origin as /v1)
//   extension         → dist/extension     (MV3 pages + module service worker)
//   extension-content → dist/extension     (content script as one IIFE file; MV3
//                                           content scripts cannot be ES modules)
//   test              → Vitest
const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const pkg = JSON.parse(readFileSync(here("./package.json"), "utf8")) as { version: string };
const apiTarget = process.env.VADE_API_URL ?? "http://localhost:18081";
// Release builds bake the production API URL into the extension (scripts/build-release.py).
const defaultApiUrl = process.env.VADE_DEFAULT_API_URL ?? "http://localhost:18081";

export default defineConfig(({ mode }) => {
  const shared = {
    plugins: [react()],
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
      __VADE_DEFAULT_API_URL__: JSON.stringify(defaultApiUrl),
    },
    // Vite's module-preload polyfill is an inline script; MV3 and the web CSP forbid inline scripts.
    build: {
      modulePreload: { polyfill: false },
      sourcemap: false,
      target: "es2022",
      // SVG sprites are referenced as `<use href="icons.svg#id">`, which does not work with data: URIs.
      assetsInlineLimit: (file: string) => (file.endsWith(".svg") ? false : undefined),
    },
  };

  if (mode === "web") {
    return {
      ...shared,
      root: here("./src/entries/web"),
      publicDir: here("./public"),
      envDir: here("."),
      build: { ...shared.build, outDir: here("./dist/web"), emptyOutDir: true },
      server: {
        port: 5173,
        strictPort: true,
        // The browser only ever talks to :5173, so cookies and Origin stay first-party.
        proxy: { "/v1": apiTarget, "/actuator": apiTarget },
      },
    };
  }

  if (mode === "extension") {
    return {
      ...shared,
      root: here("./src/entries/extension"),
      publicDir: here("./src/extension/public"),
      envDir: here("."),
      build: {
        ...shared.build,
        outDir: here("./dist/extension"),
        emptyOutDir: true,
        rollupOptions: {
          input: {
            popup: here("./src/entries/extension/popup.html"),
            "service-worker": here("./src/entries/extension/service-worker.ts"),
          },
          output: {
            // The manifest references the worker by a fixed name.
            entryFileNames: (chunk: { name: string }) =>
              chunk.name === "service-worker" ? "service-worker.js" : "assets/[name]-[hash].js",
          },
        },
      },
    };
  }

  if (mode === "extension-content") {
    return {
      ...shared,
      publicDir: false,
      envDir: here("."),
      build: {
        ...shared.build,
        outDir: here("./dist/extension"),
        emptyOutDir: false,
        lib: {
          entry: here("./src/entries/extension/smart-capture.ts"),
          formats: ["iife"],
          name: "VadeSmartCapture",
          fileName: () => "smart-capture.js",
        },
      },
    };
  }

  return {
    ...shared,
    test: {
      environment: "jsdom",
      include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.ts"],
      setupFiles: [here("./src/test/setup.ts")],
      css: { modules: { classNameStrategy: "non-scoped" } },
    },
  };
});
