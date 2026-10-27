# Vade Settings Page Override

> Revamp target: [DESIGN.md](../../../DESIGN.md). Preserve the functional rules below; the new contract takes precedence over legacy indigo and visual guidance. This page spec will be reconciled with implementation during P5 of the [revamp plan](../../../docs/product-design/UI_REVAMP_PLAN.md).

> Inherits `design-system/vade/MASTER.md`. These rules override the Master only for Settings.

**Product context:** spaced-repetition vocabulary app / account and learning preferences
**Design dials:** Variance 2/10 · Motion 2/10 · Density 7/10
**Stack:** Chrome extension · semantic HTML/CSS/vanilla JS

## Information architecture

1. Keep Settings grouped into five scan targets: Account, Appearance, Learning, Notifications & capture, Advanced.
2. Desktop may show a compact in-page section navigator; it must disappear before it competes with content on narrower screens.
3. Use one card per major decision area. Sub-settings use dividers, rows, grids, and disclosure instead of nested cards.
4. Keep everyday choices visible. Optional practice, privacy detail, notification delivery detail, and FSRS tuning use progressive disclosure.
5. Treat the current English -> Vietnamese learning pair as product context, not as two fake editable dropdowns while only one pair is supported.

## Form hierarchy

- Section title -> setting group -> field label/helper is the only typography hierarchy inside forms.
- Normal helper/body copy is at least 12px and maintains readable line-height in both themes.
- Inputs and selects are at least 44px high. Adjacent touch actions keep at least 8px separation.
- Password-enabled state uses a compact status + explanatory line; do not duplicate it with a persistent success banner.
- Password fields may share one desktop row but stack naturally on narrow screens.
- Quiet hours remain visible because they are the main notification timing control; timezone, caps, and minimum interval are secondary details.

## Save behavior

- Do not reserve permanent space for a disabled Save button.
- The sticky save bar appears only when the current form differs from its rendered baseline.
- If the learner changes a value back to its baseline, the save bar disappears automatically.
- Offer a Discard action that resets all unsaved form values to the rendered baseline.
- Saving and errors remain visible in an `aria-live="polite"` status region; successful save also uses the existing toast and removes the dirty bar.

## Visual rules

- Keep Vade Master indigo and semantic tokens; do not adopt generic palette suggestions returned by database search.
- Reserve green for success/healthy states, including password-enabled status. Indigo remains interaction/navigation.
- Avoid card soup, heavy shadows, decorative gradients, or oversized marketing typography on Settings.
- Use subtle surface contrast and 1px dividers for internal grouping.
- Motion is functional only, 150-220ms, with `prefers-reduced-motion` respected.

## Responsive acceptance

- 1440/1024px: in-page section navigator may remain visible and sticky; settings content uses the available width intentionally.
- 768px: remove the section navigator; internal three-column Learning layout collapses without narrow form controls.
- 375px: one-column groups, no horizontal scroll, all text/input/button targets remain readable and >=44px where interactive.
- Mobile sticky save bar sits above the application bottom navigation and never obscures fields/actions.

## Accessibility acceptance

- Sequential headings: page `h1`, section `h2`, setting-group `h3`.
- Every editable field keeps a visible or screen-reader label.
- `focus-visible` comes from the shared design system and remains visible on theme choices, buttons, form fields, summaries, and in-page navigation.
- Disclosure state is conveyed structurally by native `details/summary`, not color alone.
- Normal text contrast meets WCAG AA in light and dark themes.
