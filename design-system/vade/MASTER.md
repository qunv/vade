# Vade — Implementation reference

Updated 2026-10-27 for **Warm Study Notebook**. [DESIGN.md](../../DESIGN.md) is the design contract; [UI_REVAMP_PLAN.md](../../docs/product-design/UI_REVAMP_PLAN.md) tracks verification and release readiness.

## Runtime ownership

| Concern | Source |
| --- | --- |
| Semantic light/dark palette, subject colors, spacing, radius, focus, motion | `frontend/src/ui/styles/tokens.css` |
| Local font faces, provenance, license, checksums | `frontend/src/ui/styles/fonts/` |
| Web app shell and learning surfaces | `frontend/src/ui/**/*.module.css` |
| Capture popup | `frontend/src/ui/popup/Popup.module.css` |
| Focused Study | `frontend/src/ui/study/*.module.css` |
| Website-isolated Smart Capture host | Tokenized shadow stylesheet in `frontend/src/platform/extension/smart-capture/styles.ts` |
| Theme resolution and early paint | `lib/theme.js`, `theme-init.js` |
| Locale and presentation | `lib/i18n.js`, `locales/en.js`, `locales/vi.js` |
| Tab keyboard interaction | `lib/tab-navigation.js` |

Use existing semantic tokens in components. `--color-primary` is the ink CTA; `--color-on-primary` is its text. Use `--color-link` for inline links and `--color-focus` for focus. Never assume CTA text is white in dark mode.

## Visual rules

- Paper background, clean content surfaces, restrained subject pastels. Decorative notebook grid is restricted to Today’s action panel.
- Be Vietnam Pro, weights 400/500/600/700/800, served locally. IPA allows Noto Sans/DejaVu Sans/system fallback. No remote font import or runtime asset CDN.
- Body/control 16px, learning content 17–18px, meaningful metadata at least 13px; use rem. Avoid fake font weights.
- Controls at least 44×44px; primary CTA at least 48px high. Use a stronger token for control boundaries, a subtle token for decorative dividers.
- Radius 12px controls / 20px panels / 24px main panels. Offset paper shadow only on emphasized panels/CTA. Lists stay quiet.
- Functional transitions 140–200ms; reduced motion removes transitions and animation. Do not hide content behind scroll-triggered effects.
- One dominant task per step. Four Study ratings form one equal-weight decision group.
- System theme follows OS; explicit Light/Dark overrides it across every surface. Theme/locale never changes learning state.

## Navigation and continuity

Desktop: grouped Today/Reading, Grammar/IPA, Library; Progress/Mistakes/Settings are utilities. Narrow windows: five short, labeled bottom destinations and a named top utility disclosure. Keep existing route contracts and `aria-current`.

Study is focused mode without primary navigation. Popup is a capture tool. Library is owned vocabulary; Reading is discovery. Back restores Library query, filters, sort, loaded pages and scroll.

## Component and page references

Read the relevant file under [pages/](pages/) for task behavior. Page rules cannot override `DESIGN.md` or data/security contracts. Keep component ownership in its existing stylesheet rather than adding repeated override sheets.

The [local component board](preview.html) uses the same shared tokens and bundled font. It contains demonstration controls only. Generate real-extension screenshots and computed-style reports with:

```bash
npm run ui:review -- --out .runtime/ui-review/candidate
```

The report uses disposable fixture data, a new Chrome profile and a local HTTP server. It never reads the learner’s profile/API. Its contrast calculation covers text on computed solid backgrounds; visual review remains necessary for gradients, focus, interaction and content quality.

## Delivery checks

- Light/dark, EN/VI, 320/375/768/1024/1440px; no accidental horizontal page overflow.
- Normal text ≥4.5:1, large text ≥3:1, meaningful control/indicator contrast ≥3:1.
- Keyboard, visible unobscured focus, manual-activation tabs, disclosure/dialog recovery and reduced motion.
- Actual loading/empty/error/pending/conflict/success states; no invented backend progress or schedule.
- Unit/i18n, Playwright, real API/Chrome runtime, resilience, deterministic packaging and release gates appropriate to the change.
