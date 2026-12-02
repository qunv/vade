import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { searchLibrary, type LibrarySort } from "../../core/api/library";
import type { I18n } from "../../core/i18n/types";
import {
  libraryQuery,
  libraryViewParams,
  parseLibraryView,
  PRIMARY_FILTERS,
  STATE_FILTERS,
  type LibraryFilter,
  type LibraryView,
} from "../../core/library/view";
import { SaveWordButton } from "../capture/SaveWordButton";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { Icon } from "../components/Icon";
import { useI18n } from "../i18n";
import { usePlatform } from "../PlatformContext";
import { learningStateLabel, WordRow } from "../words/WordRow";
import styles from "./Library.module.css";

const SEARCH_DEBOUNCE_MS = 220;

function filterLabel(i18n: I18n, filter: LibraryFilter): string {
  if (filter === "all") return i18n.t("status.all");
  if (filter === "favorites") return i18n.t("status.favorites");
  return learningStateLabel(i18n, filter);
}

/**
 * Library (`/library`): server-side search, filters and sort with cursor paging.
 * The whole view lives in the URL (`?q=&state=&sort=`) so Back and shared links
 * reopen the same list; TanStack Query keeps loaded pages for instant return.
 */
export function LibraryScreen() {
  const i18n = useI18n();
  const { t } = i18n;
  const { api } = usePlatform();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const view = parseLibraryView(params);
  const [draft, setDraft] = useState(view.query);
  const searchRef = useRef<HTMLInputElement>(null);
  const moreRef = useRef<HTMLDetailsElement>(null);

  const setView = (next: Partial<LibraryView>) =>
    setParams(libraryViewParams({ ...view, ...next }), { replace: true, preventScrollReset: true });

  // Debounce typing into the URL; the query key follows the URL.
  const { query: currentQuery, filter, sort } = view;
  useEffect(() => {
    if (draft === currentQuery) return;
    const timer = window.setTimeout(
      () => setParams(libraryViewParams({ query: draft, filter, sort }), { replace: true, preventScrollReset: true }),
      SEARCH_DEBOUNCE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [draft, currentQuery, filter, sort, setParams]);

  const results = useInfiniteQuery({
    queryKey: ["library", view],
    queryFn: ({ pageParam }) => searchLibrary(api, libraryQuery(view, pageParam)),
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor || undefined,
    placeholderData: keepPreviousData,
  });

  const items = results.data?.pages.flatMap((page) => page.items) ?? [];
  const total = results.data?.pages[0]?.total ?? 0;
  const stateFilterActive = view.filter === "archived" || (STATE_FILTERS as readonly string[]).includes(view.filter);
  const returnTo = location.pathname + location.search;
  const title = view.query
    ? t("library.resultsFor", { query: view.query })
    : view.filter === "all"
      ? t("library.allSaved")
      : view.filter === "favorites"
        ? t("library.favoriteWords")
        : filterLabel(i18n, view.filter);
  const countLabel =
    results.isFetching && !results.isFetchingNextPage
      ? t("library.updating")
      : results.isError
        ? items.length
          ? t("library.updateFailed", { count: total })
          : t("library.couldNotLoad")
        : i18n.plural("library.count", total);

  const chooseFilter = (filter: LibraryFilter) => {
    moreRef.current?.removeAttribute("open");
    setView({ filter });
  };
  const clearSearch = () => {
    setDraft("");
    setView({ query: "" });
    searchRef.current?.focus();
  };

  return (
    <>
      <header className={styles.head}>
        <div>
          <h1>{t("library.headerTitle")}</h1>
          <p className="muted">{t("library.headerCopy")}</p>
        </div>
        <SaveWordButton />
      </header>

      <section className={styles.controls} aria-label={t("library.controlsA11y")}>
        <div className={styles.search}>
          <label className="sr-only" htmlFor="library-search">
            {t("library.searchA11y")}
          </label>
          <Icon name="search" size="sm" />
          <input
            id="library-search"
            ref={searchRef}
            type="search"
            autoComplete="off"
            placeholder={t("library.searchPlaceholder")}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape" && draft) {
                event.preventDefault();
                clearSearch();
              }
            }}
          />
          {draft ? (
            <button type="button" className={styles.clear} aria-label={t("library.clearSearch")} onClick={clearSearch}>
              <Icon name="x" size="sm" />
            </button>
          ) : null}
        </div>
        <div className={styles.toolbar}>
          <div className={styles.primaryFilters} role="group" aria-label={t("library.primaryViewsA11y")}>
            {PRIMARY_FILTERS.map((filter) => (
              <button
                key={filter}
                type="button"
                className={styles.chip}
                aria-pressed={view.filter === filter}
                onClick={() => chooseFilter(filter)}
              >
                {filterLabel(i18n, filter)}
              </button>
            ))}
          </div>
          <div className={styles.actions}>
            <details ref={moreRef} className={`${styles.more} ${stateFilterActive ? styles.moreActive : ""}`}>
              <summary>
                <span>{t("library.filters")}</span>
                {stateFilterActive ? (
                  <small className={styles.activeFilterLabel}>{filterLabel(i18n, view.filter)}</small>
                ) : null}
                <Icon name="chevron-down" size="sm" />
              </summary>
              <div className={styles.panel}>
                <span className={styles.panelLabel}>{t("library.learningState")}</span>
                <div className={styles.stateChips} role="group" aria-label={t("library.moreFiltersA11y")}>
                  {STATE_FILTERS.map((filter) => (
                    <button
                      key={filter}
                      type="button"
                      className={styles.chip}
                      aria-pressed={view.filter === filter}
                      onClick={() => chooseFilter(filter)}
                    >
                      {filterLabel(i18n, filter)}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className={styles.archived}
                  aria-pressed={view.filter === "archived"}
                  onClick={() => chooseFilter("archived")}
                >
                  {filterLabel(i18n, "archived")}
                </button>
              </div>
            </details>
            <label className={styles.sort}>
              <span className={styles.sortLabel}>{t("library.sortLabel")}</span>
              <select
                aria-label={t("library.sortA11y")}
                value={view.sort}
                onChange={(event) => setView({ sort: event.target.value as LibrarySort })}
              >
                <option value="recent">{t("library.sortRecent")}</option>
                <option value="alpha">{t("library.sortAlpha")}</option>
                <option value="due">{t("library.sortDue")}</option>
              </select>
            </label>
          </div>
        </div>
      </section>

      <section aria-labelledby="library-results-title">
        <div className={styles.resultsHead}>
          <h2 id="library-results-title">{title}</h2>
          <span className={styles.count} aria-live="polite">
            {results.isPending ? t("common.loading") : countLabel}
          </span>
        </div>
        <div className={styles.list} aria-busy={results.isFetching || undefined}>
          {results.isPending ? (
            <div aria-hidden="true">
              {Array.from({ length: 6 }, (_, index) => (
                <span key={index} className={styles.skeletonRow}>
                  <i />
                  <i />
                  <i />
                </span>
              ))}
            </div>
          ) : results.isError && !items.length ? (
            <div className={styles.empty}>
              <EmptyState
                role="alert"
                icon="Aa"
                title={t("library.couldNotLoad")}
                actions={<Button onClick={() => void results.refetch()}>{t("common.tryAgain")}</Button>}
              >
                {t("library.updateError")}
              </EmptyState>
            </div>
          ) : items.length ? (
            items.map((item) => <WordRow key={item.id} item={item} variant="list" returnTo={returnTo} />)
          ) : (
            <div className={styles.empty}>
              <LibraryEmpty
                view={view}
                onShowAll={() => {
                  setDraft("");
                  setView({ query: "", filter: "all" });
                }}
              />
            </div>
          )}
        </div>
        {results.hasNextPage ? (
          <div className={styles.pagination}>
            <Button
              busyLabel={results.isFetchingNextPage ? t("library.loadingMore") : null}
              onClick={() => void results.fetchNextPage()}
            >
              {t("library.loadMore")}
            </Button>
          </div>
        ) : null}
      </section>
    </>
  );
}

function LibraryEmpty({ view, onShowAll }: { view: LibraryView; onShowAll: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  if (view.query) {
    return (
      <EmptyState
        icon="Aa"
        title={t("library.emptyNoMatches")}
        actions={<Button onClick={onShowAll}>{t("library.showAll")}</Button>}
      >
        {t("library.emptyNoMatchesCopy", { query: view.query })}
      </EmptyState>
    );
  }
  if (view.filter !== "all") {
    return (
      <EmptyState
        icon="Aa"
        title={t("library.emptyFilterTitle", { status: filterLabel(i18n, view.filter).toLowerCase() })}
        actions={<Button onClick={onShowAll}>{t("library.showAll")}</Button>}
      >
        {t("library.emptyFilterCopy")}
      </EmptyState>
    );
  }
  return (
    <EmptyState
      icon="Aa"
      title={t("library.emptyNoneTitle")}
      actions={<Link to="/reading">{t("library.openReading")}</Link>}
    >
      {t("library.emptyNoneCopy")}
    </EmptyState>
  );
}
