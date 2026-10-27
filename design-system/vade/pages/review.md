# Vade Review Page Override

> Revamp target: [DESIGN.md](../../../DESIGN.md). Preserve the functional rules below; the new contract takes precedence over legacy indigo and visual guidance. This page spec will be reconciled with implementation during P3 of the [revamp plan](../../../docs/product-design/UI_REVAMP_PLAN.md).

> Inherits `design-system/vade/MASTER.md`. These rules override the Master only for the focused Review experience.

**Product context:** spaced-repetition vocabulary review / focused study
**Design dials:** Variance 2/10 · Motion 2/10 · Density 7/10
**Stack:** Chrome extension · semantic HTML/CSS/vanilla JS

## Review hierarchy

1. Prompt/word is the dominant focal point.
2. Pronunciation is one compact 44px+ control attached to the prompt.
3. Revealed answer is the second visual layer; examples are supporting content, not equal-weight blocks.
4. Rating actions sit immediately after the answer and remain reachable by keyboard shortcuts 1–4.
5. Rating selection receives an inline visual receipt and authoritative next-review feedback before the next card replaces the current one.
6. Session metadata is tertiary. Avoid duplicate labels for card mode/type; show the `New` badge only when it changes the learner's mental model.

## Visual rules

- Keep the Master indigo interaction palette. Reserve green for completion/success, red/amber/blue/green rating semantics only inside rating controls.
- Use semantic tokens from `design-system.css`; no page-specific raw brand colors.
- Keep the main review surface visually quiet: one card, one answer surface, one action region.
- Session state is tertiary plain text (`Review session · 2 of 5`), never a button-like pill competing with the rating controls.
- Revealed answers use a low-emphasis tinted surface without a decorative accent rail; the prompt remains visually dominant.
- Rating previews include a relative-time cue (`in 6m`, `in 1d`) and keyboard badges remain secondary to the rating label.
- Reduce vertical eye travel versus the global app. Desktop content should normally fit without scrolling for short meanings/examples.
- Maintain a 4/8px rhythm; target page density is intentionally higher than the rest of the application.

## Interaction rules

- All interactive targets are at least 44×44px with at least 8px separation where adjacent.
- Keyboard order matches visual order. Preserve Space reveal, H hint, P pronunciation, 1–4 rating, Esc home.
- Show visible `:focus-visible` states and never remove the shared focus ring.
- Async rating submission disables duplicate input but keeps the chosen rating visually emphasized.
- Use 150–220ms state transitions. Do not add decorative motion; honor `prefers-reduced-motion`.
- Do not rely on color alone for rating/selection state: selected controls retain text and an explicit inline feedback message.

## Responsive rules

- 375px: no horizontal scrolling; rating grid becomes 2×2; prompt and answer wrap naturally; actions remain ≥44px.
- 768px+: four rating buttons in one row.
- Landscape/short viewport: reduce outer/prompt whitespace before shrinking typography or controls.

## Accessibility acceptance

- Normal text contrast, including small secondary text, is ≥4.5:1 in both themes; the 3:1 threshold applies only to large text.
- Icon-only pronunciation control keeps a descriptive `aria-label`.
- Inline rating feedback uses `aria-live="polite"` and does not steal focus.
- Server/transport errors remain available in a separate live region with a recovery path where applicable.
