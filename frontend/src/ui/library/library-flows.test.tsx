import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../core/api/errors";
import { createI18n } from "../../core/i18n/i18n";
import { fakeAuth, renderApp, type ApiHandler } from "../../test/fakePlatform";

const en = createI18n("en");
const t = (key: string, params?: Record<string, string | number>) => en.t(key, params);

const word = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  display_text: id,
  primary_meaning: `${id} nghĩa`,
  learning_state: "NEW",
  enrichment_status: "READY",
  ...extra,
});

function libraryApi(pages: (params: URLSearchParams) => { items: unknown[]; total: number; next_cursor?: string }) {
  const requests: URLSearchParams[] = [];
  const handler: ApiHandler = (path) => {
    if (path.startsWith("/v1/library?")) {
      const params = new URLSearchParams(path.split("?")[1]);
      requests.push(params);
      return pages(params);
    }
    throw new Error(`unexpected ${path}`);
  };
  return { handler, requests, last: () => requests.at(-1) ?? new URLSearchParams() };
}

describe("Library", () => {
  it("searches as you type (debounced) and keeps the view in the URL", async () => {
    const api = libraryApi((params) =>
      params.get("q") === "run"
        ? { items: [word("run")], total: 1 }
        : { items: [word("alpha"), word("beta")], total: 2 },
    );
    const { auth } = fakeAuth("signedIn");
    const { router } = renderApp("/library", auth, ["en-US"], api.handler);
    expect(await screen.findByText(en.plural("library.count", 2))).toBeInTheDocument();
    expect(api.last().get("status")).toBe("ACTIVE");

    fireEvent.change(screen.getByLabelText(t("library.searchA11y")), { target: { value: "run" } });
    await waitFor(() => expect(router.state.location.search).toBe("?q=run"));
    expect(
      await screen.findByRole("heading", { level: 2, name: t("library.resultsFor", { query: "run" }) }),
    ).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /run/ })).toBeInTheDocument();
    expect(api.requests.filter((p) => p.get("q") === "r" || p.get("q") === "ru")).toHaveLength(0);

    fireEvent.keyDown(screen.getByLabelText(t("library.searchA11y")), { key: "Escape" });
    await waitFor(() => expect(router.state.location.search).toBe(""));
  });

  it("filters by favorites, learning state and archive, and sorts", async () => {
    const api = libraryApi(() => ({ items: [word("alpha", { favorite: true })], total: 1 }));
    const { auth } = fakeAuth("signedIn");
    const { router } = renderApp("/library", auth, ["en-US"], api.handler);
    await screen.findByText(en.plural("library.count", 1));
    expect(screen.getByRole("img", { name: t("library.favoriteA11y") })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: t("status.favorites") }));
    await waitFor(() => expect(api.last().get("favorite")).toBe("true"));
    expect(router.state.location.search).toBe("?state=favorites");
    expect(screen.getByRole("heading", { level: 2, name: t("library.favoriteWords") })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: t("library.stateNeedsAttention") }));
    await waitFor(() => expect(api.last().get("learning_state")).toBe("DIFFICULT"));
    expect(api.last().get("favorite")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: t("status.archived") }));
    await waitFor(() => expect(api.last().get("status")).toBe("ARCHIVED"));

    fireEvent.change(screen.getByLabelText(t("library.sortA11y")), { target: { value: "alpha" } });
    await waitFor(() => expect(api.last().get("sort")).toBe("alpha"));
    expect(router.state.location.search).toBe("?state=archived&sort=alpha");
  });

  it("restores a view from the URL and pages with the cursor", async () => {
    const api = libraryApi((params) =>
      params.get("cursor") === "c2"
        ? { items: [word("gamma")], total: 3 }
        : { items: [word("alpha"), word("beta")], total: 3, next_cursor: "c2" },
    );
    const { auth } = fakeAuth("signedIn");
    renderApp("/library?state=due&sort=due", auth, ["en-US"], api.handler);
    await screen.findByText(en.plural("library.count", 3));
    expect(api.last().get("learning_state")).toBe("DUE");
    expect(api.last().get("sort")).toBe("due");

    fireEvent.click(screen.getByRole("button", { name: t("library.loadMore") }));
    expect(await screen.findByRole("link", { name: /gamma/ })).toBeInTheDocument();
    expect(api.last().get("cursor")).toBe("c2");
    expect(api.last().get("offset")).toBeNull();
    expect(screen.queryByRole("button", { name: t("library.loadMore") })).toBeNull();
    expect(screen.getAllByRole("link", { name: /alpha|beta|gamma/ })).toHaveLength(3);
  });

  it("explains empty results and resets filters", async () => {
    const api = libraryApi((params) =>
      params.get("q") ? { items: [], total: 0 } : { items: [word("alpha")], total: 1 },
    );
    const { auth } = fakeAuth("signedIn");
    const { router } = renderApp("/library?q=zzz", auth, ["en-US"], api.handler);
    expect(await screen.findByRole("heading", { name: t("library.emptyNoMatches") })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t("library.showAll") }));
    await waitFor(() => expect(router.state.location.search).toBe(""));
    expect(await screen.findByRole("link", { name: /alpha/ })).toBeInTheDocument();
  });

  it("offers a retry when loading fails", async () => {
    let fail = true;
    const { auth } = fakeAuth("signedIn");
    renderApp("/library", auth, ["en-US"], (path) => {
      if (!path.startsWith("/v1/library")) throw new Error(path);
      if (fail) throw new ApiError({ code: "HTTP_503", status: 503 });
      return { items: [word("alpha")], total: 1 };
    });
    const alert = await screen.findByRole("alert", {}, { timeout: 4000 });
    fail = false;
    fireEvent.click(within(alert).getByRole("button", { name: t("common.tryAgain") }));
    expect(await screen.findByRole("link", { name: /alpha/ })).toBeInTheDocument();
  });

  it("opens a word with a way back to the same view", async () => {
    const api = libraryApi(() => ({ items: [word("alpha")], total: 1 }));
    const { auth } = fakeAuth("signedIn");
    const { router } = renderApp("/library?sort=alpha", auth, ["en-US"], (path, init) =>
      path.startsWith("/v1/library") ? api.handler(path, init) : {},
    );
    fireEvent.click(await screen.findByRole("link", { name: /alpha/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/library/alpha"));
    expect(router.state.location.state).toEqual({ returnTo: "/library?sort=alpha" });
  });
});
