import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

// Layering (see docs/product-design/WEB_APP_PLAN.md §3.1):
//   core               → pure TS: no React, no ui/platform imports, no chrome.*
//   ui                 → React; may use core and ports, never platform or chrome.*
//   platform/web       → browser APIs only, no chrome.*
//   platform/extension, entries/extension → the only places allowed to touch chrome.*
const noChrome = {
  "no-restricted-globals": ["error", { name: "chrome", message: "chrome.* belongs in src/platform/extension." }],
};
const restrictImports = (patterns) => ({ "no-restricted-imports": ["error", { patterns }] });

export default defineConfig([
  globalIgnores(["dist", "node_modules", ".vitest", ".playwright"]),
  {
    files: ["**/*.{ts,tsx,js}"],
    extends: [js.configs.recommended, tseslint.configs.strict],
    languageOptions: { ecmaVersion: 2022, globals: { ...globals.browser } },
  },
  {
    files: ["src/**/*.tsx"],
    extends: [reactHooks.configs.flat["recommended-latest"]],
  },
  {
    files: ["*.{js,ts}", "scripts/**/*.{js,mjs,ts}"],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ["src/core/**"],
    rules: {
      ...noChrome,
      ...restrictImports([
        { group: ["react", "react-*", "@tanstack/*"], message: "core must stay framework-free." },
        { group: ["**/ui/**", "**/platform/**", "**/entries/**"], message: "core must not depend on outer layers." },
      ]),
    },
  },
  {
    files: ["src/ui/**"],
    rules: {
      ...noChrome,
      ...restrictImports([
        { group: ["**/platform/**", "**/entries/**"], message: "ui reaches the platform through ports only." },
      ]),
    },
  },
  {
    files: ["src/platform/web/**", "src/entries/web/**"],
    rules: noChrome,
  },
]);
