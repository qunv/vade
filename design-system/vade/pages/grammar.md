# Grammar — Page contract

Inherits [DESIGN.md](../../../DESIGN.md) and the [implementation reference](../MASTER.md). Current verification: [UI_REVAMP_QA.md](../../../docs/product-design/UI_REVAMP_QA.md).

- Preserve `#/grammar`, group/topic links and `?tab=learn|practice|produce`.
- Coral start panel highlights one evidence-based recommendation or continuation; index tiles use quiet surfaces.
- Group mental-model explanation and detailed formulas live in disclosure. On narrow screens the duplicate anchor strip is hidden; the complete information is available in the disclosure, keeping the first topic reachable early.
- Lesson rhythm: core distinction → example → actual typed quick check → explanation → stopping point. Deep material remains optional.
- Preserve journey state, contextual practice/production, finite sessions, mistake evidence and unscored learning semantics.
- Tabs use arrows/Home/End to move focus and Enter/Space to activate; native route links preserve history.
- Cases: index, group, topic, quick-check feedback, practice/produce, completion, empty recovery. Tests: `grammar.spec.ts`, `notebook.spec.ts`, runtime gate.
