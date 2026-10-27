# Reading — Page contract

Inherits [DESIGN.md](../../../DESIGN.md) and the [implementation reference](../MASTER.md). Current verification: [UI_REVAMP_QA.md](../../../docs/product-design/UI_REVAMP_QA.md).

- Route `#/reading`; discovery is separate from Library ownership and review scheduling.
- Teal featured article with source/title/excerpt, then the primary Read action before secondary expression hints.
- “Read for meaning first” is a disclosure. Its explanatory copy remains available without dominating the first viewport.
- Article opens at its source; reading completion requires the learner’s explicit confirmation. Do not imply full text is stored.
- Expression reflection stays in a modal drawer with focus containment, Escape and return to trigger. Save only explicit choices; synchronize saved states across repeated article entries.
- Loading copy reports waiting, not fabricated backend phases. Empty/error/retry remain actionable.
- Verify the featured Read action appears in the first 375px-wide viewport. Tests: `reading.spec.ts`, `qa.spec.ts`, runtime gate.
