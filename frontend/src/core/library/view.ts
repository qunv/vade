// Library view state as URL search params, so Back/links restore the same view
// (DESIGN.md §3.7). Mirrors libraryRoute/libraryQueryPayload in the extension.
import type { LibraryLearningState, LibraryQuery, LibrarySort } from "../api/library";

export const PRIMARY_FILTERS = ["all", "favorites"] as const;
export const STATE_FILTERS = ["new", "due", "learning", "difficult", "mature"] as const;
export type LibraryFilter = (typeof PRIMARY_FILTERS)[number] | (typeof STATE_FILTERS)[number] | "archived";
export const SORTS: readonly LibrarySort[] = ["recent", "alpha", "due"];

export interface LibraryView {
  readonly query: string;
  readonly filter: LibraryFilter;
  readonly sort: LibrarySort;
}

const FILTERS: readonly string[] = [...PRIMARY_FILTERS, ...STATE_FILTERS, "archived"];

export function parseLibraryView(params: URLSearchParams): LibraryView {
  const filter = params.get("state") ?? "all";
  const sort = params.get("sort") ?? "recent";
  return {
    query: params.get("q") ?? "",
    filter: FILTERS.includes(filter) ? (filter as LibraryFilter) : "all",
    sort: (SORTS as readonly string[]).includes(sort) ? (sort as LibrarySort) : "recent",
  };
}

/** Search params for a view; defaults are omitted so the plain URL stays `/library`. */
export function libraryViewParams(view: LibraryView): URLSearchParams {
  const params = new URLSearchParams();
  if (view.query) params.set("q", view.query);
  if (view.filter !== "all") params.set("state", view.filter);
  if (view.sort !== "recent") params.set("sort", view.sort);
  return params;
}

export function libraryQuery(view: LibraryView, cursor = ""): LibraryQuery {
  const stateFilter = (STATE_FILTERS as readonly string[]).includes(view.filter);
  return {
    query: view.query.trim(),
    status: view.filter === "archived" ? "ARCHIVED" : "ACTIVE",
    learningState: stateFilter ? (view.filter.toUpperCase() as LibraryLearningState) : "",
    favorite: view.filter === "favorites",
    sort: view.sort,
    limit: 50,
    cursor,
  };
}
