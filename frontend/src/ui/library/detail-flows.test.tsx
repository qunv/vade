import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../core/api/errors";
import { createI18n } from "../../core/i18n/i18n";
import { fakeAuth, renderApp, type ApiHandler } from "../../test/fakePlatform";

const en = createI18n("en");
const t = (key: string, params?: Record<string, string | number>) => en.t(key, params);

type Json = Record<string, unknown>;
interface Call {
  method: string;
  path: string;
  body: Json | null;
}

const meaning = (id: string, text: string, extra: Json = {}) => ({
  id,
  meaning_text: text,
  part_of_speech: "adjective",
  selected: false,
  is_primary: false,
  ...extra,
});

const detailFixture = (extra: Json = {}): Json => ({
  id: "w1",
  item: {
    id: "i1",
    display_text: "resilient",
    language: "en",
    pronunciations: [{ id: "p1", phonetic: "/rɪˈzɪliənt/", is_primary: true }],
  },
  translation_language: "vi",
  meanings: [meaning("m1", "kiên cường", { selected: true, is_primary: true }), meaning("m2", "đàn hồi")],
  status: "ACTIVE",
  favorite: false,
  version: 3,
  tags: [],
  contexts: [
    {
      id: "c1",
      context_sentence: "The team acted resiliently. Resilient was the word they used.",
      page_title: "Daily News",
      captured_at: "2026-01-02T10:00:00Z",
    },
  ],
  enrichment: { status: "READY" },
  learning: { cards: [] },
  ...extra,
});

interface Script {
  detail?: () => Json;
  library?: (query: string) => Json;
  preferences?: Json;
  patch?: (body: Json) => unknown;
}

function setup(script: Script = {}) {
  const calls: Call[] = [];
  const handler: ApiHandler = (path, init) => {
    const method = init?.method ?? "GET";
    const body = init?.body ? (JSON.parse(String(init.body)) as Json) : null;
    calls.push({ method, path, body });
    if (path === "/v1/vocabulary/w1" && method === "GET") return (script.detail ?? detailFixture)();
    if (path === "/v1/vocabulary/w1" && method === "PATCH") return script.patch ? script.patch(body ?? {}) : {};
    if (path === "/v1/learning-preferences") return script.preferences ?? {};
    if (path === "/v1/vocabulary/w1/meanings" || path === "/v1/vocabulary/w1/enrich") return {};
    if (path === "/v1/practice/events") return {};
    if (path.startsWith("/v1/library?") && script.library) {
      return script.library(new URLSearchParams(path.slice(path.indexOf("?") + 1)).get("q") ?? "");
    }
    if (path === "/v1/vocabulary/senses/preview") {
      return { meanings: [{ position: 1, part_of_speech: "adjective", meaning_text: "bền bỉ", recommended: true }] };
    }
    if (path === "/v1/library" || path.startsWith("/v1/library?") || path === "/v1/home") return {};
    throw new Error(`unexpected ${method} ${path}`);
  };
  return { calls, handler };
}

const open = (url: string, script?: Script) => {
  const { auth } = fakeAuth("signedIn");
  const s = setup(script);
  const view = renderApp(url, auth, ["en-US"], s.handler);
  return { ...view, calls: s.calls };
};

describe("Word detail", () => {
  it("renders the word, meanings and contexts, and tab changes update ?tab=", async () => {
    const { router } = open("/library/w1");
    expect(await screen.findByRole("heading", { level: 1, name: "resilient" })).toBeInTheDocument();
    expect(screen.getByText("/rɪˈzɪliənt/")).toBeInTheDocument();
    expect(screen.getByText("kiên cường")).toBeInTheDocument();
    expect(screen.getByText("đàn hồi")).toBeInTheDocument();
    const highlighted = screen.getByText("Resilient", { selector: "mark" });
    expect(highlighted.parentElement).toHaveTextContent(
      "The team acted resiliently. Resilient was the word they used.",
    );
    fireEvent.click(screen.getByRole("tab", { name: t("word.tabLearning") }));
    await waitFor(() => expect(router.state.location.search).toBe("?tab=learning"));
    expect(await screen.findByText(t("learning.whenBack"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: t("word.tabPractice") }));
    await waitFor(() => expect(router.state.location.search).toBe("?tab=practice"));
    expect(screen.getByText(t("practice.chooseMode"))).toBeInTheDocument();
  });

  it("credits Wiktionary only when an offline meaning is shown", async () => {
    open("/library/w1", {
      detail: () =>
        detailFixture({
          meanings: [meaning("m1", "kiên cường", { selected: true, is_primary: true, source_name: "wiktionary" })],
        }),
    });
    expect(await screen.findByText("kiên cường")).toBeInTheDocument();
    expect(screen.getByText(t("word.attributionLead"), { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "CC BY-SA 4.0" })).toHaveAttribute(
      "href",
      "https://creativecommons.org/licenses/by-sa/4.0/",
    );
  });

  it("labels an untranslated English definition", async () => {
    open("/library/w1", {
      detail: () =>
        detailFixture({
          meanings: [
            meaning("m1", "To increase rapidly.", {
              selected: true,
              is_primary: true,
              source_name: "dictionaryapi_en",
            }),
            meaning("m2", "tăng tốc", { source_name: "wiktionary" }),
          ],
        }),
    });
    const english = await screen.findByText("To increase rapidly.");
    expect(english).toHaveAttribute("lang", "en");
    expect(screen.getAllByText(t("word.englishDefinition"))).toHaveLength(1);
    expect(screen.getByText("tăng tốc")).not.toHaveAttribute("lang");
  });

  it("shows no attribution for meanings from other sources", async () => {
    open("/library/w1");
    expect(await screen.findByText("kiên cường")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Wiktionary" })).toBeNull();
  });

  it("opens a synonym that is already saved", async () => {
    const { router } = open("/library/w1", {
      detail: () =>
        detailFixture({
          meanings: [meaning("m1", "kiên cường", { selected: true, is_primary: true, synonyms: ["hardy", "tough"] })],
        }),
      library: (query) => ({ items: query === "tough" ? [{ id: "w9", display_text: "Tough" }] : [], total: 0 }),
    });
    fireEvent.click(await screen.findByRole("button", { name: t("word.exploreSynonymA11y", { word: "tough" }) }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/library/w9"));
  });

  it("offers to save a synonym that is not in the library", async () => {
    const { calls } = open("/library/w1", {
      detail: () =>
        detailFixture({
          meanings: [meaning("m1", "kiên cường", { selected: true, is_primary: true, synonyms: ["hardy"] })],
        }),
      library: () => ({ items: [{ id: "w2", display_text: "hardiness" }], total: 1 }),
    });
    fireEvent.click(await screen.findByRole("button", { name: t("word.exploreSynonymA11y", { word: "hardy" }) }));
    expect(await screen.findByDisplayValue("hardy")).toBeInTheDocument();
    expect(await screen.findByRole("radio", { name: /bền bỉ/ }, { timeout: 3000 })).toBeChecked();
    expect(calls.some((c) => c.path.startsWith("/v1/library?") && c.path.includes("q=hardy"))).toBe(true);
  });

  it("goes back to the library return route", async () => {
    const { router } = open("/library/w1");
    fireEvent.click(await screen.findByRole("button", { name: t("word.backLibrary") }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/library"));
  });

  it("toggles favorite with the detail version and toasts", async () => {
    const { calls } = open("/library/w1");
    fireEvent.click(await screen.findByRole("button", { name: t("word.favoriteAdd") }));
    expect(await screen.findByText(t("word.favoriteUpdated"))).toBeInTheDocument();
    const patch = calls.find((call) => call.method === "PATCH");
    expect(patch?.path).toBe("/v1/vocabulary/w1");
    expect(patch?.body).toStrictEqual({ version: 3, favorite: true });
  });

  it("keeps at least one meaning and sends the chosen primary", async () => {
    const { calls } = open("/library/w1");
    fireEvent.click(await screen.findByLabelText(t("word.includeMeaningA11y", { meaning: "kiên cường" })));
    expect(await screen.findByText(t("word.keepMeaning"))).toBeInTheDocument();
    expect(calls.some((call) => call.path.endsWith("/meanings"))).toBe(false);
    expect(screen.getByLabelText(t("word.includeMeaningA11y", { meaning: "kiên cường" }))).toBeChecked();

    fireEvent.click(screen.getByLabelText(t("word.makePrimaryA11y", { meaning: "đàn hồi" })));
    await waitFor(() => expect(calls.some((call) => call.path.endsWith("/meanings"))).toBe(true));
    expect(calls.find((call) => call.path.endsWith("/meanings"))?.body).toStrictEqual({
      meanings: [
        { id: "m1", selected: true, is_primary: false },
        { id: "m2", selected: true, is_primary: true },
      ],
    });
    expect(await screen.findByText(t("common.saved"))).toBeInTheDocument();
  });

  it("shows a conflict toast and refetches on VOCAB_LIBRARY_CONFLICT", async () => {
    const { calls } = open("/library/w1", {
      patch: () => {
        throw new ApiError({ status: 409, code: "VOCAB_LIBRARY_CONFLICT" });
      },
    });
    fireEvent.click(await screen.findByRole("button", { name: t("word.favoriteAdd") }));
    expect(await screen.findByText(t("word.conflict"))).toBeInTheDocument();
    await waitFor(() =>
      expect(calls.filter((c) => c.method === "GET" && c.path === "/v1/vocabulary/w1")).toHaveLength(2),
    );
  });

  it("saves the memory form through updateVocabulary", async () => {
    const { calls } = open("/library/w1");
    await screen.findByRole("heading", { level: 1, name: "resilient" });
    fireEvent.change(screen.getByLabelText(t("word.tags")), { target: { value: "a, b" } });
    fireEvent.click(screen.getByRole("button", { name: t("word.saveMemory") }));
    expect(await screen.findByText(t("word.memorySaved"))).toBeInTheDocument();
    expect(calls.find((call) => call.method === "PATCH")?.body).toStrictEqual({
      version: 3,
      custom_meaning: "",
      personal_note: "",
      tags: ["a", "b"],
    });
  });

  it("shows not-studied copy for a new word and FSRS info for a reviewed card", async () => {
    const first = open("/library/w1?tab=learning");
    expect(await screen.findByText(t("learning.notStudied"))).toBeInTheDocument();
    first.unmount();

    const due = new Date(Date.now() + 3 * 86_400_000).toISOString();
    open("/library/w1?tab=learning", {
      detail: () =>
        detailFixture({
          learning: {
            cards: [
              {
                card_id: "k1",
                card_type: "RECALL_MEANING",
                state: "REVIEW",
                introduced_at: "2026-01-01T00:00:00Z",
                last_review_at: "2026-01-02T00:00:00Z",
                due_at: due,
                stability: 2.5,
                difficulty: 5,
                repetitions: 4,
                lapses: 1,
                history: [{ reviewed_at: "2026-01-02T00:00:00Z", rating: 3, next_due_at: due, next_state: "REVIEW" }],
              },
            ],
          },
        }),
    });
    expect(await screen.findByText(t("learning.fsrsDetails"))).toBeInTheDocument();
    expect(screen.queryByText(t("learning.notStudied"))).toBeNull();
    expect(screen.getByText("2.5d")).toBeInTheDocument();
    expect(screen.getByText("5.0/10")).toBeInTheDocument();
    expect(screen.getByText(t("learning.cardClozeLocked"))).toBeInTheDocument();
    expect(screen.getByText(/Good · Recall meaning|Good ·/)).toBeInTheDocument();
  });

  it("records unscored practice events and never touches review endpoints", async () => {
    const { calls } = open("/library/w1?tab=practice", { preferences: { typing_practice_enabled: true } });
    fireEvent.click(await screen.findByRole("button", { name: t("practice.modeTyping") }));
    const input = screen.getByPlaceholderText(t("practice.typePlaceholder"));
    fireEvent.change(input, { target: { value: "Resilient" } });
    fireEvent.click(screen.getByRole("button", { name: t("practice.check") }));
    expect(await screen.findByText(t("practice.correct", { answer: "resilient" }))).toBeInTheDocument();
    await waitFor(() => expect(calls.some((c) => c.path === "/v1/practice/events")).toBe(true));
    const typing = calls.find((c) => c.path === "/v1/practice/events");
    expect(typing?.body).toMatchObject({
      activity: "TYPING_RECALL",
      domain: "VOCABULARY",
      target_key: "recall:resilient",
      correct: true,
      metadata: { vocabulary_id: "w1" },
    });

    fireEvent.click(screen.getByRole("button", { name: t("practice.modeProductive") }));
    fireEvent.click(screen.getByRole("button", { name: t("practice.revealEnglish") }));
    fireEvent.click(screen.getByRole("button", { name: t("practice.recallRemembered") }));
    await waitFor(() =>
      expect(calls.filter((c) => c.path === "/v1/practice/events").map((c) => c.body?.activity)).toContain(
        "PRODUCTIVE_RECALL_SELF_CHECK",
      ),
    );
    expect(screen.getByText(t("practice.recallRecordedClear"))).toBeInTheDocument();
    expect(calls.some((c) => c.path.startsWith("/v1/reviews"))).toBe(false);
  });

  it("hides modes the learning preferences disable", async () => {
    open("/library/w1?tab=practice", {
      preferences: {
        productive_recall_enabled: false,
        cloze_practice_enabled: false,
        listening_practice_enabled: false,
      },
    });
    expect(await screen.findByRole("button", { name: t("practice.modeSentence") })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t("practice.modeProductive") })).toBeNull();
    expect(screen.queryByRole("button", { name: t("practice.modeTyping") })).toBeNull();
  });

  it("offers retry for failed enrichment and POSTs the enrich endpoint", async () => {
    const { calls } = open("/library/w1", {
      detail: () => detailFixture({ enrichment: { status: "FAILED_PROVIDER" } }),
    });
    const retry = await screen.findByRole("button", { name: t("enrichment.retry") });
    fireEvent.click(retry);
    expect(await screen.findByText(t("enrichment.queued"))).toBeInTheDocument();
    expect(calls.some((c) => c.method === "POST" && c.path === "/v1/vocabulary/w1/enrich")).toBe(true);
  });

  it("does not offer retry when enrichment is ready", async () => {
    open("/library/w1");
    const heading = await screen.findByText(t("word.dictionaryInfo"));
    expect(
      within(heading.closest("details") as HTMLElement).queryByRole("button", { name: t("enrichment.retry") }),
    ).toBeNull();
  });
});
