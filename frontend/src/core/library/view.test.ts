import { describe, expect, it } from "vitest";
import { libraryQuery, libraryViewParams, parseLibraryView } from "./view";

describe("library view", () => {
  it("round-trips through URL params and drops defaults", () => {
    const view = parseLibraryView(new URLSearchParams("q=run&state=difficult&sort=alpha"));
    expect(view).toEqual({ query: "run", filter: "difficult", sort: "alpha" });
    expect(libraryViewParams(view).toString()).toBe("q=run&state=difficult&sort=alpha");
    expect(libraryViewParams({ query: "", filter: "all", sort: "recent" }).toString()).toBe("");
  });

  it("ignores unknown filters and sorts", () => {
    expect(parseLibraryView(new URLSearchParams("state=evil&sort=random"))).toEqual({
      query: "",
      filter: "all",
      sort: "recent",
    });
  });

  it("maps a view to the API query", () => {
    expect(libraryQuery({ query: " run ", filter: "due", sort: "due" }, "c1")).toEqual({
      query: "run",
      status: "ACTIVE",
      learningState: "DUE",
      favorite: false,
      sort: "due",
      limit: 50,
      cursor: "c1",
    });
    expect(libraryQuery({ query: "", filter: "archived", sort: "recent" })).toMatchObject({
      status: "ARCHIVED",
      learningState: "",
    });
    expect(libraryQuery({ query: "", filter: "favorites", sort: "recent" })).toMatchObject({ favorite: true });
  });
});
