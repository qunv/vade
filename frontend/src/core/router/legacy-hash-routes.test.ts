import { describe, expect, it } from "vitest";
import { speechLocale } from "../ipa/pronunciation";
import { detailRoute, grammarRoute, libraryRoute, parseRoute, safeReturnRoute } from "./legacy-hash-routes";

describe("legacy hash routes", () => {
  it("full app routes detail and deterministic fallback", () => {
    expect(parseRoute("#/library/abc")).toStrictEqual({ name: "detail", id: "abc", tab: "word" });
    expect(parseRoute("#/library/abc?tab=learning")).toStrictEqual({ name: "detail", id: "abc", tab: "learning" });
    expect(parseRoute("#/library/abc?tab=unknown")).toStrictEqual({ name: "detail", id: "abc", tab: "word" });
    expect(parseRoute("#/library/topics")).toStrictEqual({ name: "reading" });
    expect(parseRoute("#/library/topics/work")).toStrictEqual({ name: "reading" });
    expect(parseRoute("#/library?q=resilient&state=difficult&sort=alpha")).toStrictEqual({
      name: "library",
      query: "resilient",
      filter: "difficult",
      sort: "alpha",
    });
    expect(parseRoute("#/library?state=unknown&sort=unknown")).toStrictEqual({ name: "library" });
    expect(libraryRoute({ query: "at a crossroads", filter: "due", sort: "due" })).toBe(
      "#/library?q=at+a+crossroads&state=due&sort=due",
    );
    expect(detailRoute("a b", "practice")).toBe("#/library/a%20b?tab=practice");
    expect(parseRoute("#/progress")).toStrictEqual({ name: "progress" });
    expect(parseRoute("#/reading")).toStrictEqual({ name: "reading" });
    expect(parseRoute("#/grammar")).toStrictEqual({ name: "grammar" });
    expect(parseRoute("#/grammar/present-perfect")).toStrictEqual({ name: "grammar", topicId: "present-perfect" });
    expect(parseRoute("#/grammar/present-perfect?tab=practice")).toStrictEqual({
      name: "grammar",
      topicId: "present-perfect",
      tab: "practice",
    });
    expect(parseRoute("#/grammar/group/tenses-time")).toStrictEqual({ name: "grammar", groupId: "tenses-time" });
    expect(parseRoute("#/grammar?tab=produce")).toStrictEqual({ name: "grammar", tab: "produce" });
    expect(grammarRoute({ topicId: "present-perfect", tab: "practice" })).toBe(
      "#/grammar/present-perfect?tab=practice",
    );
    expect(grammarRoute({ groupId: "tenses-time" })).toBe("#/grammar/group/tenses-time");
    expect(parseRoute("#/grammar?tab=unknown")).toStrictEqual({ name: "grammar" });
    expect(parseRoute("#/ipa")).toStrictEqual({ name: "ipa" });
    expect(parseRoute("#/ipa?tab=speaking")).toStrictEqual({ name: "ipa", tab: "speaking" });
    expect(parseRoute("#/ipa?tab=unknown")).toStrictEqual({ name: "ipa" });
    expect(parseRoute("#/mistakes")).toStrictEqual({ name: "mistakes" });
    expect(safeReturnRoute("#/home")).toBe("#/home");
    expect(safeReturnRoute("#/reading")).toBe("#/reading");
    expect(safeReturnRoute("#/grammar")).toBe("#/grammar");
    expect(safeReturnRoute("#/grammar?tab=produce")).toBe("#/grammar?tab=produce");
    expect(safeReturnRoute("#/grammar/present-perfect?tab=practice")).toBe("#/grammar/present-perfect?tab=practice");
    expect(safeReturnRoute("#/ipa")).toBe("#/ipa");
    expect(safeReturnRoute("#/ipa?tab=speaking")).toBe("#/ipa?tab=speaking");
    expect(safeReturnRoute("#/mistakes")).toBe("#/mistakes");
    expect(safeReturnRoute("#/library?q=resilient&state=difficult&sort=alpha")).toBe(
      "#/library?q=resilient&state=difficult&sort=alpha",
    );
    expect(safeReturnRoute("https://evil.invalid")).toBe("#/library");
    expect(safeReturnRoute("#/unknown")).toBe("#/library");
    expect(safeReturnRoute("#/library/other")).toBe("#/library");
  });

  it("pronunciation locale defaults English to en-US", () => {
    expect(speechLocale("en")).toBe("en-US");
    expect(speechLocale("en", "en-GB")).toBe("en-GB");
    expect(speechLocale("vi")).toBe("vi-VN");
  });
});
