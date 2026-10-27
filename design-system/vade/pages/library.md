# Library — Page Override

> Revamp target: [DESIGN.md](../../../DESIGN.md). Preserve the functional rules below; the new contract takes precedence over legacy palette, typography and visual restrictions. This page spec will be reconciled with implementation during P4 of the [revamp plan](../../../docs/product-design/UI_REVAMP_PLAN.md).

**Stack:** Chrome extension · semantic HTML/CSS/vanilla JS

This file overrides `design-system/vade/MASTER.md` only for the Library page.

## Product job

Library is the learner’s **owned vocabulary memory**, not a discovery feed, review queue, or analytics dashboard. Discovery remains in Today’s Reading; Today remains the daily learning conductor.

The page should answer quickly:

1. Did I save this word or expression?
2. What does it mean to me?
3. Where is it in my learning journey / when will it return?

## Hierarchy

1. `Your vocabulary` identifies the surface without a large hero.
2. Search is the dominant control and must appear before management controls.
3. `All` and `Favorites` are quick views; learning-state filters and sort are secondary/progressive controls.
4. The first useful vocabulary row should appear by roughly y=360 or earlier at 375×812 with default controls collapsed.
5. Do not repeat `Saved vocabulary` / `Your words` labels when one contextual result heading is enough.

## Vocabulary row

Scanning order is **term → meaning → learning timing/state**.

- Term: 16px+ and strongest text weight.
- Meaning: 15px+; it is learning content, not metadata.
- IPA: supporting text, 13px+ where present.
- Metadata: only information that changes a learner decision (part of speech, next review timing, enrichment attention).
- Do not repeat the current EN → VI pair or personal tags on every row; those belong in detail unless they disambiguate a mixed-language collection.
- The whole row is one 44px+ target that opens detail.

## Learning language

Backend semantic states remain authoritative. Library may translate them into learner-facing copy without changing API values:

- `NEW` → `Not studied`
- `DUE` → `Due`
- `LEARNING` → `Learning`
- `DIFFICULT` → `Needs attention`
- `MATURE` → `Long-term`

Avoid judgmental or scheduler-internal terminology where a clearer learner phrase exists.

## Continuity

- Query, filter, and sort are encoded in the Library URL.
- Detail Back returns to the exact prior Library route.
- If the learner loaded additional pages, opening Detail and returning must keep the already-loaded list and scroll position instead of collapsing to page 1.
- Search responses must be race-safe; stale requests never replace a newer query/filter state.

## Search and empty states

- Search updates after a short debounce and provides an explicit 44px+ Clear action; Escape clears while keeping focus.
- No-results states explain how to recover and offer Show all.
- A truly empty Library may point to Today’s Reading as a discovery starting point, but must not reintroduce Topic discovery inside Library.

## Visual / interaction rules

- Follow Vade’s minimal/low-variance system; avoid dashboard density, claymorphism, card grids, and decorative gamification here.
- Use spacing, typography, and subtle surfaces before extra dividers/borders.
- All interactive targets ≥44×44px, visible keyboard focus, WCAG AA text contrast, no horizontal page overflow at 375/768/1024/1440 widths.
- Motion stays subtle (150–300ms) and must respect `prefers-reduced-motion`.
