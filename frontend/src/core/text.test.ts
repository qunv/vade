import { describe, expect, it } from "vitest";
import { normalizeSelection } from "./text";

describe("normalizeSelection", () => {
  it("collapses inner whitespace and trims the ends", () => {
    expect(normalizeSelection("  take\n  off\t ")).toBe("take off");
  });

  it("returns an empty string for whitespace-only input", () => {
    expect(normalizeSelection(" \n\t ")).toBe("");
  });
});
