# Vade frontend (React)

One React + TypeScript codebase that builds both the Vade web app and the Chrome
extension. Plan and decisions: [WEB_APP_PLAN.md](../docs/product-design/WEB_APP_PLAN.md).

Status: the web app and the Chrome extension both ship from here (the vanilla
`extension/chrome/` was removed in P5). Extension pages and content scripts talk to
the service worker through the typed contract in `src/core/extension/messages.ts`.

## Layout

| Path                     | Rule                                                                                |
| ------------------------ | ----------------------------------------------------------------------------------- |
| `src/core`               | Pure TypeScript. No React, no `chrome.*`, no imports from `ui`/`platform`/`entries` |
| `src/ui`                 | React components. Uses `core` and ports only                                        |
| `src/platform/web`       | Browser implementations of the ports. No `chrome.*`                                 |
| `src/platform/extension` | `chrome.*` implementations of the ports                                             |
| `src/entries/web`        | Web entry → `dist/web`                                                              |
| `src/entries/extension`  | Popup, module service worker → `dist/extension`; Smart Capture → one IIFE file      |
| `src/extension/public`   | `manifest.json` and other files copied verbatim into the extension                  |

ESLint enforces the layer rules (`eslint.config.js`).

## Commands

Run from the repository root:

```bash
npm ci --prefix frontend --ignore-scripts
make dev-web                 # Vite on http://localhost:5173, proxies /v1 to :18081
make build-web               # → frontend/dist/web
make build-extension-react   # → frontend/dist/extension (Load unpacked in chrome://extensions)
make test-frontend           # typecheck, lint, format, Vitest, build, build contract
make test-frontend-runtime   # loads both builds in real Chrome (CHROME_BIN overrides)
```

## Build contract

`scripts/check-build.mjs` fails the build when output would break MV3 or the web CSP:
inline or remote `<script>`, `eval`/`new Function`, dynamic `import()` or DOM globals in
the service worker, or an ES-module content script.

## Dependencies

Versions are pinned exactly (`.npmrc` `save-exact`) and chosen at least two weeks after
release. TypeScript stays on 6.0.x because `typescript-eslint` 8 supports `<6.1`.
`make test-security` requires zero high/critical advisories in runtime dependencies and zero
critical advisories in tooling.
