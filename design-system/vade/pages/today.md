# Today — Page contract

Inherits [DESIGN.md](../../../DESIGN.md) and the [implementation reference](../MASTER.md). Current verification: [UI_REVAMP_QA.md](../../../docs/product-design/UI_REVAMP_QA.md).

- Route `#/home`; one action panel with resume → due → New priority.
- A true first-use state leads to Reading and explains that Save does not start learning. Complete is reserved for an existing learner with no available work.
- Header states the situation; action panel explains the next step without repeating a long introduction.
- Honey paper grid is confined to the main action panel. Completion uses success tint. At most two optional coach suggestions.
- Counts, review timing and recommendations use existing server/session evidence; no invented backend progress or schedule.
- Cases: due, New, resume, complete, first use, error; tests in `today.spec.ts`, `notebook.spec.ts` and the real runtime gate.
