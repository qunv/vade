import { describe, expect, it } from "vitest";
import { meaningSelection, parseTags, primaryPracticeMeaning, senseSynonyms } from "./vocabulary";

describe("vocabulary helpers", () => {
  it("normalizes, deduplicates and bounds synonyms (ported from vocabulary-ui.test.js)", () => {
    expect(
      senseSynonyms({
        synonyms: [" sturdy ", "Sturdy", "robust  strong", "", ...Array.from({ length: 10 }, (_, i) => `s${i}`)],
      }),
    ).toEqual(["sturdy", "robust strong", "s0", "s1", "s2", "s3", "s4", "s5"]);
  });

  it("prefers the personal meaning, then primary, selected, first", () => {
    const meanings = [
      { id: "a", meaning_text: "first" },
      { id: "b", meaning_text: "selected", selected: true },
      { id: "c", meaning_text: "primary", is_primary: true },
    ];
    expect(primaryPracticeMeaning({ custom_meaning: "mine", meanings })).toBe("mine");
    expect(primaryPracticeMeaning({ meanings })).toBe("primary");
    expect(primaryPracticeMeaning({ meanings: meanings.slice(0, 2) })).toBe("selected");
    expect(primaryPracticeMeaning({ meanings: [] })).toBe("");
  });

  it("builds a valid meaning selection", () => {
    const meanings = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(meaningSelection(meanings, new Set(), null)).toBeNull();
    expect(meaningSelection(meanings, new Set(["b", "c"]), "a")).toEqual([
      { id: "a", selected: false, is_primary: false },
      { id: "b", selected: true, is_primary: true },
      { id: "c", selected: true, is_primary: false },
    ]);
    expect(meaningSelection(meanings, new Set(["a", "c"]), "c")?.find((m) => m.is_primary)?.id).toBe("c");
  });

  it("parses comma-separated tags", () => {
    expect(parseTags(" work, , travel ,idioms")).toEqual(["work", "travel", "idioms"]);
  });
});
