import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../core/api/errors";
import { createI18n } from "../../core/i18n/i18n";
import { createMemoryStorageArea } from "../../core/storage-area";
import { fakeAuth, renderApp, type ApiHandler } from "../../test/fakePlatform";

const en = createI18n("en");
const t = (key: string, params?: Record<string, string | number>) => en.t(key, params);

const home = (overrides: Record<string, unknown> = {}) => ({
  due_count: 0,
  new_count: 0,
  new_available: 0,
  introduced_today: 0,
  preferences: { new_cards_per_day: 10 },
  recent: [],
  ...overrides,
});

const reviewCard = (id: string, extra: Record<string, unknown> = {}) => ({
  card_id: id,
  card_type: "RECALL_MEANING",
  schedule_version: 3,
  display_text: id,
  primary_meaning: `${id}-nghĩa`,
  source_language: "en",
  translation_language: "vi",
  ...extra,
});

interface Script {
  home?: Record<string, unknown>;
  queue?: Record<string, unknown>[];
  due?: Record<string, unknown>[];
  answer?: (cardId: string, body: Record<string, unknown>) => unknown;
}

function api(script: Script, posts: { cardId: string; body: Record<string, unknown> }[] = []): ApiHandler {
  return (path, init) => {
    if (path === "/v1/home") return home(script.home);
    if (path.startsWith("/v1/practice/mistakes")) return { items: [] };
    if (path.startsWith("/v1/reading/today")) return { articles: [] };
    if (path === "/v1/learning-preferences") return { auto_play_pronunciation: false };
    if (path.startsWith("/v1/study/queue")) return { items: script.queue ?? [], due_count: 0, new_available: 0 };
    if (path.startsWith("/v1/reviews/due")) return { items: script.due ?? [] };
    if (path.endsWith("/previews"))
      return {
        items: [1, 2, 3, 4].map((rating) => ({
          rating,
          due_at: new Date(Date.now() + rating * 86_400_000).toISOString(),
        })),
      };
    const answer = path.match(/^\/v1\/reviews\/([^/]+)\/answer$/);
    if (answer && init?.method === "POST") {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      posts.push({ cardId: decodeURIComponent(answer[1] ?? ""), body });
      return script.answer
        ? script.answer(answer[1] ?? "", body)
        : { due_at: new Date(Date.now() + 3 * 86_400_000).toISOString() };
    }
    throw new Error(`unexpected ${init?.method ?? "GET"} ${path}`);
  };
}

beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: query.includes("reduce"),
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
});

describe("Today", () => {
  it("starts a due-only review session", async () => {
    const { auth } = fakeAuth("signedIn");
    const { router } = renderApp(
      "/home",
      auth,
      ["en-US"],
      api({ home: { due_count: 2, new_available: 3 }, due: [reviewCard("alpha"), reviewCard("beta")] }),
    );
    expect(await screen.findByRole("heading", { level: 1, name: en.plural("home.dueReady", 2) })).toBeInTheDocument();
    expect(screen.getByText(t("home.dueNow"))).toBeInTheDocument();
    expect(screen.getByText(t("home.newAfterReviews"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t("study.startReviews") }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/review"));
    expect(await screen.findByRole("heading", { level: 1, name: "alpha" })).toBeInTheDocument();
  });

  it("offers to reload session state when local storage cannot be read", async () => {
    const { auth } = fakeAuth("signedIn");
    const session = createMemoryStorageArea();
    const outbox = createMemoryStorageArea();
    const read = vi.spyOn(session, "get").mockRejectedValue(new Error("Storage unavailable"));
    renderApp("/home", auth, ["en-US"], api({}), () => ({ session, outbox }));
    expect(await screen.findByRole("alert")).toHaveTextContent(t("home.sessionLoadError"));
    read.mockRestore();
    fireEvent.click(screen.getByRole("button", { name: t("common.tryAgain") }));
    expect(await screen.findByRole("heading", { level: 1, name: t("home.firstHeadline") })).toBeInTheDocument();
  });

  it("guides a first-time learner to reading", async () => {
    const { auth } = fakeAuth("signedIn");
    const { router } = renderApp("/home", auth, ["en-US"], api({}));
    expect(await screen.findByRole("heading", { level: 1, name: t("home.firstHeadline") })).toBeInTheDocument();
    expect(screen.getByText(t("home.emptyTitle"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t("home.firstAction") }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/reading"));
  });

  it("shows completion without a primary action and lists recent words", async () => {
    const { auth } = fakeAuth("signedIn");
    renderApp(
      "/home",
      auth,
      ["en-US"],
      api({
        home: {
          introduced_today: 4,
          recent: [{ id: "w1", display_text: "resilient", primary_meaning: "kiên cường", learning_state: "LEARNING" }],
        },
      }),
    );
    expect(await screen.findByRole("heading", { level: 1, name: t("home.caughtUp") })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t("study.startReviews") })).toBeNull();
    expect(screen.getByRole("link", { name: /resilient/ })).toHaveAttribute("href", "/library/w1");
  });
});

describe("Study", () => {
  it("retries a card load error and restores focus to the card", async () => {
    let unavailable = true;
    const { auth } = fakeAuth("signedIn");
    const respond = api({ queue: [reviewCard("alpha")] });
    renderApp("/review", auth, ["en-US"], (path, init) => {
      if (path.startsWith("/v1/study/queue") && unavailable) {
        throw new ApiError({ code: "CLIENT_NETWORK_ERROR" });
      }
      return respond(path, init);
    });
    expect(await screen.findByRole("heading", { name: t("review.cardLoadError") })).toHaveFocus();
    expect(screen.queryByText(t("review.emptyTitle"))).toBeNull();
    unavailable = false;
    fireEvent.click(screen.getByRole("button", { name: t("common.tryAgain") }));
    expect(await screen.findByRole("heading", { name: "alpha" })).toHaveFocus();
  });

  it("reveals, rates with server previews, then shows the summary", async () => {
    const posts: { cardId: string; body: Record<string, unknown> }[] = [];
    const { auth } = fakeAuth("signedIn");
    renderApp("/review", auth, ["en-US"], api({ queue: [reviewCard("alpha"), reviewCard("beta")] }, posts));

    expect(await screen.findByRole("heading", { level: 1, name: "alpha" })).toBeInTheDocument();
    expect(screen.queryByText("alpha-nghĩa")).toBeNull();
    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(await screen.findByText("alpha-nghĩa")).toHaveFocus();
    expect(await screen.findByText(t("review.ratingDue", { interval: "3d" }))).toBeInTheDocument();

    await act(async () => fireEvent.keyDown(window, { key: "3" }));
    expect(await screen.findByRole("heading", { level: 1, name: "beta" })).toHaveFocus();
    expect(posts[0]).toMatchObject({
      cardId: "alpha",
      body: { rating: 3, schedule_version: 3, response_data: { hint_used: false } },
    });

    fireEvent.click(screen.getByRole("button", { name: /hint/i }));
    fireEvent.click(screen.getByRole("button", { name: /reveal answer/i }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /again/i })));
    expect(await screen.findByRole("heading", { level: 1, name: t("review.summaryTitle") })).toBeInTheDocument();
    expect(posts[1]).toMatchObject({ cardId: "beta", body: { rating: 1, response_data: { hint_used: true } } });
  });

  it("introduces a new card before asking for recall", async () => {
    const { auth } = fakeAuth("signedIn");
    renderApp(
      "/review",
      auth,
      ["en-US"],
      api({ queue: [reviewCard("fresh", { is_new: true, part_of_speech: "noun" })] }),
    );
    expect(await screen.findByRole("heading", { level: 1, name: "fresh" })).toBeInTheDocument();
    expect(screen.getByText("fresh-nghĩa")).toBeInTheDocument();
    expect(screen.getByText("noun")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(t("review.tryRecall"), "i") }));
    expect(screen.queryByText("fresh-nghĩa")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /reveal answer/i }));
    expect(screen.getByText("fresh-nghĩa")).toBeInTheDocument();
  });

  it("does not leak the English term on recall-term cards", async () => {
    const { auth } = fakeAuth("signedIn");
    renderApp(
      "/review",
      auth,
      ["en-US"],
      api({
        queue: [
          reviewCard("resilient", {
            card_type: "RECALL_TERM",
            primary_meaning: "kiên cường",
            phonetic: "/rɪˈzɪliənt/",
            example_sentence: "They were resilient.",
          }),
        ],
      }),
    );
    expect(await screen.findByRole("heading", { level: 1, name: "kiên cường" })).toBeInTheDocument();
    expect(screen.queryByText("resilient")).toBeNull();
    expect(screen.queryByText("resilient", { selector: "mark" })).toBeNull();
    expect(screen.queryByText("/rɪˈzɪliənt/")).toBeNull();
    expect(screen.queryByRole("button", { name: t("review.pronounceA11y") })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /reveal answer/i }));
    expect(screen.getByText("resilient", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("resilient", { selector: "mark" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("review.pronounceA11y") })).toBeInTheDocument();
  });

  it("keeps an offline answer and says so", async () => {
    const { auth } = fakeAuth("signedIn");
    renderApp(
      "/review",
      auth,
      ["en-US"],
      api({
        queue: [reviewCard("alpha")],
        answer: () => {
          throw new ApiError({ code: "CLIENT_NETWORK_ERROR" });
        },
      }),
    );
    await screen.findByRole("heading", { level: 1, name: "alpha" });
    fireEvent.click(screen.getByRole("button", { name: /reveal answer/i }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /good/i })));
    expect(await screen.findByRole("heading", { level: 1, name: t("review.summaryTitle") })).toBeInTheDocument();
  });

  it("explains an empty queue", async () => {
    const { auth } = fakeAuth("signedIn");
    renderApp("/review", auth, ["en-US"], api({ queue: [] }));
    expect(await screen.findByRole("heading", { level: 1, name: t("review.emptyTitle") })).toBeInTheDocument();
    expect(screen.getByText(t("review.empty.default"))).toBeInTheDocument();
  });
});
