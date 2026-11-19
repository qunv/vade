import { describe, expect, it } from "vitest";
import { safeNextPath } from "./next-path";

describe("safeNextPath", () => {
  it("keeps in-app paths with their query", () => {
    expect(safeNextPath("/home")).toBe("/home");
    expect(safeNextPath("/library/abc?tab=word")).toBe("/library/abc?tab=word");
    expect(safeNextPath("/grammar/group/x#frag")).toBe("/grammar/group/x");
  });

  it("rejects anything that could leave the app", () => {
    for (const value of [
      "https://evil.example/home",
      "//evil.example/home",
      "/\\evil.example",
      "javascript:alert(1)",
      "home",
      "/auth/handoff",
      "/signin",
      "/unknown",
      "",
      undefined,
      42,
    ]) {
      expect(safeNextPath(value), String(value)).toBe("/home");
    }
    expect(safeNextPath("//x", "/settings")).toBe("/settings");
  });
});
