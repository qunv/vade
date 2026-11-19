import { describe, expect, it } from "vitest";
import { buildCloze, checkPracticeAnswer, normalizePracticeAnswer, primaryPracticeMeaning } from "./practice";

describe("practice", () => {
  it("practice answer comparison is normalization-only and deterministic", () => {
    expect(normalizePracticeAnswer("  Resilient   ")).toBe("resilient");
    expect(checkPracticeAnswer("RESILIENT", "resilient")).toBe(true);
    expect(checkPracticeAnswer("resilience", "resilient")).toBe(false);
  });

  it("cloze replaces the practiced term without inventing context", () => {
    expect(buildCloze("The economy remained resilient despite shocks.", "resilient")).toBe(
      "The economy remained _____ despite shocks.",
    );
    expect(buildCloze("No matching word here.", "resilient")).toBe("No matching word here.");
  });

  it("practice meaning respects user primary selection", () => {
    expect(primaryPracticeMeaning({ meanings: [{ meaning_text: "a" }, { meaning_text: "b", is_primary: true }] })).toBe(
      "b",
    );
    expect(primaryPracticeMeaning({ custom_meaning: "my meaning", meanings: [{ meaning_text: "a" }] })).toBe(
      "my meaning",
    );
  });
});
