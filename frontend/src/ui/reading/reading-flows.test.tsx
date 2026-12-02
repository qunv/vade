import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { ApiError } from "../../core/api/errors";
import { createI18n } from "../../core/i18n/i18n";
import { fakeAuth, renderApp, type ApiHandler } from "../../test/fakePlatform";

const en = createI18n("en");
const t = (key: string, params?: Record<string, string | number>) => en.t(key, params);

const expression = (id: string, text: string, extra: Record<string, unknown> = {}) => ({
  id,
  text,
  kind: "PHRASE",
  cefr_level: "B2",
  meaning: `${text} nghĩa`,
  meaning_language: "vi",
  ...extra,
});

const article = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: `Story ${id}`,
  url: `https://news.example/${id}`,
  summary: `Summary ${id}`,
  publisher: `Publisher ${id}`,
  topic: "Technology",
  topic_ids: ["tech"],
  reading_minutes: 4,
  difficulty: "B2",
  published_at: "2026-11-19T08:00:00Z",
  expressions: [],
  ...extra,
});

function digest(overrides: Record<string, unknown> = {}) {
  return {
    date: "2026-11-19",
    topics: [
      { id: "tech", label: "Technology", article_ids: ["a1", "a4"], rank: 1 },
      { id: "world", label: "World", article_ids: ["a2", "a3", "a5"], rank: 2 },
    ],
    articles: [
      article("a1", {
        recommended_rank: 1,
        expressions: [
          expression("e1", "roll out"),
          expression("e2", "headwind", { kind: "WORD" }),
          expression("e3", "on the back foot", { kind: "IDIOM", saved: true }),
        ],
      }),
      article("a2", { recommended_rank: 2, topic: "World", topic_ids: ["world"] }),
      article("a3", { recommended_rank: 3, topic: "World", topic_ids: ["world"] }),
      article("a4", { topic: "Technology", topic_ids: ["tech"] }),
      article("a5", { topic: "World", topic_ids: ["world"] }),
    ],
    ...overrides,
  };
}

function readingApi(data: unknown = digest()) {
  const captures: Record<string, unknown>[] = [];
  const handler: ApiHandler = (path, init) => {
    if (path.startsWith("/v1/reading/today")) return data;
    if (path === "/v1/vocabulary/senses/preview") return { meanings: [] };
    if (path === "/v1/vocabulary/captures") {
      captures.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      return { card_id: `c${captures.length}` };
    }
    throw new Error(`unexpected ${path}`);
  };
  return { handler, captures };
}

async function openReading(path = "/reading", data: unknown = digest()) {
  const api = readingApi(data);
  const { auth } = fakeAuth("signedIn");
  const view = renderApp(path, auth, ["en-US"], api.handler);
  await screen.findByRole("heading", { level: 1, name: t("reading.title") });
  return { ...view, api };
}

/** The launcher of the best pick. */
const featureLauncher = () => screen.getByRole("button", { name: new RegExp(t("reading.viewAndSaveExpressions")) });

describe("Today's Reading", () => {
  beforeEach(() => window.sessionStorage.clear());

  it("shows the date, best pick with publisher and link, secondary picks and grouped stories", async () => {
    await openReading();
    expect(screen.getByText(en.formatDate(new Date("2026-11-19T12:00:00"), { dateStyle: "long" }))).toBeInTheDocument();
    expect(
      screen.getByText(t("reading.recommendedReadMeta", { time: t("reading.readingTime", { minutes: 4 }) })),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Story a1" })).toBeInTheDocument();
    expect(screen.getByText("Publisher a1")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: t("reading.readArticle") });
    expect(link).toHaveAttribute("href", "https://news.example/a1");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");

    const secondary = screen.getByRole("complementary", { name: t("reading.twoMore") });
    expect(within(secondary).getByRole("link", { name: /Story a2/ })).toBeInTheDocument();
    expect(within(secondary).getByRole("link", { name: /Story a3/ })).toBeInTheDocument();
    // Remaining stories are grouped by topic below.
    expect(screen.getByRole("heading", { level: 3, name: "Technology" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "World" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Story a4/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Story a5/ })).toBeInTheDocument();
    expect(screen.getAllByText(t("reading.learningCue.focusedRead")).length).toBeGreaterThan(0);
  });

  it("filters by topic, keeps it in the URL and restores All", async () => {
    const { router } = await openReading();
    fireEvent.click(screen.getByRole("button", { name: /World/ }));
    await waitFor(() => expect(router.state.location.search).toBe("?topic=world"));
    expect(screen.getByRole("button", { name: /World/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(t("reading.bestInTopic", { topic: "World" }))).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Story a2" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Story a4/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: new RegExp(t("reading.allTopics")) }));
    await waitFor(() => expect(router.state.location.search).toBe(""));
    expect(screen.getByRole("link", { name: /Story a4/ })).toBeInTheDocument();
  });

  it("falls back to all topics for an unknown topic", async () => {
    await openReading("/reading?topic=nope");
    expect(screen.getByRole("button", { name: new RegExp(t("reading.allTopics")) })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("link", { name: /Story a4/ })).toBeInTheDocument();
  });

  it("marks an opened article, lets you mark it read and reveals the stop notice for the best pick", async () => {
    await openReading();
    expect(screen.queryByText(t("reading.markRead"))).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: t("reading.readArticle") }));
    expect(screen.getByText(t("reading.opened"))).toBeInTheDocument();
    expect(screen.queryByText(t("reading.stopTitle"))).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: t("reading.markRead") }));
    expect(screen.getByText(t("reading.read"))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t("reading.markRead") })).toBeNull();
    expect(screen.getByText(t("reading.stopTitle"))).toBeInTheDocument();
    // A reload keeps the state for the same digest date.
    expect(window.sessionStorage.getItem("vade.reading.2026-11-19")).toContain("a1");
  });

  it("restores read state from the session for the same date", async () => {
    window.sessionStorage.setItem(
      "vade.reading.2026-11-19",
      JSON.stringify({ opened: ["a1", "a4"], read: ["a1"], saved: {} }),
    );
    await openReading();
    expect(screen.getByText(t("reading.stopTitle"))).toBeInTheDocument();
    expect(screen.getByText(t("reading.opened"))).toBeInTheDocument();
  });

  it("adds selected expressions from the drawer to the Library", async () => {
    const { api } = await openReading();
    expect(screen.getByText(t("reading.savedInLibraryCount", { count: 1 }))).toBeInTheDocument();
    const launcher = featureLauncher();
    fireEvent.click(launcher);

    const dialog = await screen.findByRole("dialog", { name: t("reading.keepExpressionsTitle") });
    expect(within(dialog).getByText("roll out nghĩa")).toHaveAttribute("lang", "vi");
    expect(within(dialog).getByText(`${t("reading.expressionKind.idiom")} · B2`)).toBeInTheDocument();
    const saved = within(dialog).getByRole("checkbox", {
      name: t("reading.expressionA11y", { expression: "on the back foot" }),
    });
    expect(saved).toBeChecked();
    expect(saved).toBeDisabled();
    expect(within(dialog).getByText(t("reading.savedCount", { count: 1 }))).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: t("reading.addSelected") })).toBeDisabled();

    fireEvent.click(
      within(dialog).getByRole("checkbox", { name: t("reading.expressionA11y", { expression: "roll out" }) }),
    );
    fireEvent.click(
      within(dialog).getByRole("checkbox", { name: t("reading.expressionA11y", { expression: "headwind" }) }),
    );
    expect(within(dialog).getByRole("status")).toHaveTextContent(t("reading.selectedCount", { count: 2 }));
    fireEvent.click(within(dialog).getByRole("button", { name: t("reading.addSelectedCount", { count: 2 }) }));

    expect(await screen.findByText(t("reading.addedToast", { count: 2 }))).toBeInTheDocument();
    await waitFor(() => expect(api.captures).toHaveLength(2));
    expect(api.captures.map((body) => body.text).sort()).toEqual(["headwind", "roll out"]);
    for (const body of api.captures) expect(body.metadata).toMatchObject({ origin: "TODAYS_READING" });

    // Now saved: checked and disabled, and counted on the launcher.
    expect(
      within(dialog).getByRole("checkbox", { name: t("reading.expressionA11y", { expression: "roll out" }) }),
    ).toBeDisabled();
    expect(within(dialog).getByText(t("reading.savedCount", { count: 3 }))).toBeInTheDocument();
    expect(screen.getByText(t("reading.savedInLibraryCount", { count: 3 }))).toBeInTheDocument();

    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(launcher).toHaveFocus();
  });

  it("keeps offline expressions out of the saved count and updates them on reconnect", async () => {
    let online = false;
    let saved = false;
    const captureIds: string[] = [];
    const { auth } = fakeAuth("signedIn");
    // Older tabs wrote queued captures into the same receipt as confirmed saves.
    sessionStorage.setItem("vade.reading.2026-11-19", JSON.stringify({ saved: { a1: ["e1"] } }));
    renderApp("/reading", auth, ["en-US"], (path, init) => {
      if (path.startsWith("/v1/reading/today")) {
        const data = digest();
        if (saved)
          data.articles[0] = article("a1", {
            recommended_rank: 1,
            expressions: [
              expression("e1", "roll out", { saved: true }),
              expression("e2", "headwind"),
              expression("e3", "on the back foot", { saved: true }),
            ],
          });
        return data;
      }
      if (path.endsWith("/senses/preview")) return { meanings: [] };
      if (path === "/v1/vocabulary/captures") {
        captureIds.push(JSON.parse(String(init?.body)).client_capture_id);
        if (!online) throw new ApiError({ code: "CLIENT_NETWORK_ERROR" });
        saved = true;
        return {};
      }
      throw new Error(path);
    });

    await screen.findByRole("heading", { level: 1, name: t("reading.title") });
    fireEvent.click(featureLauncher());
    let dialog = within(await screen.findByRole("dialog"));
    const choice = () =>
      dialog.getByRole("checkbox", { name: t("reading.expressionA11y", { expression: "roll out" }) });
    expect(choice()).toBeEnabled();
    fireEvent.click(choice());
    fireEvent.click(await dialog.findByRole("button", { name: t("reading.addSelectedCount", { count: 1 }) }));
    await dialog.findByText(t("reading.captureQueued"));
    expect(choice()).toBeDisabled();
    expect(dialog.getByRole("status")).toHaveTextContent(t("reading.savedCount", { count: 1 }));
    expect(screen.queryByText(en.plural("reading.addedToast", 1))).toBeNull();

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.click(featureLauncher());
    dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(t("reading.captureQueued"))).toBeInTheDocument();
    online = true;
    fireEvent(window, new Event("online"));
    await waitFor(() => expect(dialog.getByRole("status")).toHaveTextContent(t("reading.savedCount", { count: 2 })));
    expect(dialog.queryByText(t("reading.captureQueued"))).toBeNull();
    expect(captureIds).toHaveLength(2);
    expect(new Set(captureIds).size).toBe(1);
  });

  it("closes the drawer with the close button", async () => {
    await openReading();
    fireEvent.click(featureLauncher());
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: t("common.close") }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("hides learning metrics when local analysis is not allowed", async () => {
    const data = digest();
    data.articles = data.articles.map((item) => ({ ...item, capabilities: ["display"] }));
    await openReading("/reading", data);
    expect(screen.queryByText(t("reading.learningCue.focusedRead"))).toBeNull();
    expect(screen.queryByText(/B2 · ~4 min/)).toBeNull();
  });

  it("offers a retry when the feeds are unavailable", async () => {
    let fail = true;
    const { auth } = fakeAuth("signedIn");
    renderApp("/reading", auth, ["en-US"], (path) => {
      if (!path.startsWith("/v1/reading/today")) throw new Error(path);
      if (fail) throw new ApiError({ code: "READING_UNAVAILABLE", status: 503 });
      return digest();
    });
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText(t("errors.readingUnavailable"))).toBeInTheDocument();
    fail = false;
    fireEvent.click(within(alert).getByRole("button", { name: t("common.tryAgain") }));
    expect(await screen.findByRole("heading", { level: 3, name: "Story a1" })).toBeInTheDocument();
  });

  it("explains an empty digest", async () => {
    await openReading("/reading", digest({ articles: [], topics: [] }));
    expect(screen.getByRole("heading", { name: t("reading.emptyTitle") })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: t("reading.readArticle") })).toBeNull();
  });

  it("shows the recent-fallback and stale notices", async () => {
    await openReading("/reading", digest({ stale: true, recent_fallback: true }));
    expect(screen.getByText(t("reading.stale"))).toBeInTheDocument();
    expect(screen.getByText(t("reading.recentFallback"))).toBeInTheDocument();
  });
});
