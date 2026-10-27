# Progress — Page contract

Inherits [DESIGN.md](../../../DESIGN.md) and the [implementation reference](../MASTER.md). Current verification: [UI_REVAMP_QA.md](../../../docs/product-design/UI_REVAMP_QA.md).

- Route `#/progress`, accessible as a utility on desktop and in the narrow-window utility menu.
- Show actionable review status, up to four main metrics, then the next seven days and secondary vocabulary health.
- Preserve server-authoritative review workload, separate planned New work and definitions of scored attempts / remembered rate. Practice accuracy is not FSRS retention.
- Workload has a readable text equivalent in its accessible label. Seven columns use wrapping labels and flexible row heights, including at 320px and larger browser text.
- Charts use clean surfaces, restrained semantic color and explicit labels. No decorative grid, synthetic streak pressure or hidden-only definitions.
- Tests: `app-secondary-views.test.js`, `notebook.spec.ts` and runtime gate.
