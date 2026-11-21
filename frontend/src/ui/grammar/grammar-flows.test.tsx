import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { grammarStartRecommendation } from "../../core/grammar/journey";
import { grammarLesson, localizeGrammarValue } from "../../core/grammar/lessons";
import { GRAMMAR_GROUPS, GRAMMAR_TOPICS, grammarTopic } from "../../core/grammar/map";
import { filterGrammarTopics } from "../../core/grammar/search";
import { grammarPracticeForTopic } from "../../core/grammar/practice";
import { createI18n } from "../../core/i18n/i18n";
import { GRAMMAR_TRANSFORMS } from "../../core/practice/production";
import { fakeAuth, renderApp } from "../../test/fakePlatform";

const en = createI18n("en");
const vi = createI18n("vi");
const t = (key: string, params?: Record<string, string | number>) => en.t(key, params);

const TOPIC_ID = "present-perfect";
const topic = grammarTopic(TOPIC_ID);
const lesson = grammarLesson(TOPIC_ID);
const group = GRAMMAR_GROUPS.find((item) => item.subgroups.some((sub) => sub.topicIds.includes(TOPIC_ID)));
if (!topic || !lesson?.quickCheck || !group) throw new Error("fixture topic is missing");
const quickCheck = lesson.quickCheck;
const heroFormula = lesson.heroFormula || lesson.forms[0]?.formula || "";
const transform = GRAMMAR_TRANSFORMS[0];
if (!transform) throw new Error("fixture transform is missing");

interface Recorded {
  paths: string[];
  events: Record<string, unknown>[];
}

async function openGrammar(
  path: string,
  { locales = ["en-US"], mistakes = [] as unknown[] }: { locales?: string[]; mistakes?: unknown[] } = {},
) {
  const recorded: Recorded = { paths: [], events: [] };
  const { auth } = fakeAuth("signedIn");
  const view = renderApp(path, auth, locales, (requested, init) => {
    recorded.paths.push(requested);
    if (requested.startsWith("/v1/practice/mistakes?domain=GRAMMAR")) return { items: mistakes };
    if (requested.startsWith("/v1/practice/mistakes")) return { items: [] };
    if (requested === "/v1/practice/events") {
      recorded.events.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      return {};
    }
    throw new Error(`unexpected ${requested}`);
  });
  return { ...view, recorded };
}

const pathname = (view: Awaited<ReturnType<typeof openGrammar>>) => view.router.state.location.pathname;
/** The answer feedback live region (the app shell has other status regions). */
const answerFeedback = () =>
  waitFor(() => {
    const found = screen
      .getAllByRole("status")
      .find((el) => [t("grammar.correct"), t("grammar.notQuite")].some((label) => el.textContent?.includes(label)));
    if (!found) throw new Error("no feedback yet");
    return found;
  });
const lessonHeading = () => screen.findByRole("heading", { level: 2, name: topic.title });

describe("Grammar index and search", () => {
  it("shows the title, the start card and the group cards", async () => {
    await openGrammar("/grammar");
    expect(await screen.findByRole("heading", { level: 1, name: t("grammar.title") })).toBeTruthy();
    expect(await screen.findByRole("heading", { name: t("grammar.startNewTitle") })).toBeTruthy();
    expect(screen.getByRole("link", { name: t("grammar.startLesson") }).getAttribute("href")).toBe(
      "/grammar/basic-word-order",
    );
    for (const item of GRAMMAR_GROUPS) {
      expect(screen.getByRole("link", { name: new RegExp(t(item.titleKey)) })).toBeTruthy();
    }
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual(["true", "false", "false"]);
  });

  it("recommends recovering the topic with recent mistakes", async () => {
    await openGrammar("/grammar", {
      mistakes: [{ domain: "GRAMMAR", target_key: TOPIC_ID, attempts: 4, mistakes: 3, recent_wrong: 2 }],
    });
    expect(await screen.findByRole("heading", { name: t("grammar.startRecoverTitle") })).toBeTruthy();
    expect(screen.getByRole("link", { name: t("grammar.reviewDistinction") }).getAttribute("href")).toBe(
      `/grammar/${TOPIC_ID}`,
    );
  });

  it("filters topics from the search and clears it", async () => {
    await openGrammar("/grammar");
    fireEvent.click(await screen.findByText(t("grammar.searchGrammar")));
    const input = screen.getByLabelText(t("grammar.searchA11y"));
    fireEvent.change(input, { target: { value: "present perfect" } });
    const count = filterGrammarTopics({ query: "present perfect" }).length;
    expect(count).toBeGreaterThan(0);
    expect(await screen.findByRole("heading", { name: t("grammar.searchResultsTitle", { count }) })).toBeTruthy();
    expect(document.querySelector(`[data-grammar-topic="${TOPIC_ID}"]`)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: t("grammar.startNewTitle") })).toBeNull();

    fireEvent.change(input, { target: { value: "zzzz-no-such-topic" } });
    expect(await screen.findByText(t("grammar.emptyTitle"))).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: t("grammar.clear") }));
    expect(await screen.findByRole("heading", { name: t("grammar.browseTitle") })).toBeTruthy();
    expect((screen.getByLabelText(t("grammar.searchA11y")) as HTMLInputElement).value).toBe("");
  });
});

describe("Grammar navigation and lessons", () => {
  it("opens a group, then a topic lesson, and goes back up one level at a time", async () => {
    const view = await openGrammar("/grammar");
    fireEvent.click(await screen.findByRole("link", { name: new RegExp(t(group.titleKey)) }));
    expect(await screen.findByRole("heading", { level: 2, name: t(group.titleKey) })).toBeTruthy();
    expect(pathname(view)).toBe(`/grammar/group/${group.id}`);
    expect(screen.getByText(t("grammar.mentalModel"))).toBeTruthy();
    for (const sub of group.subgroups) expect(screen.getByText(t(sub.titleKey))).toBeTruthy();

    const row = document.querySelector(`[data-grammar-topic="${TOPIC_ID}"]`);
    if (!(row instanceof HTMLElement)) throw new Error("topic row missing");
    fireEvent.click(row);
    await lessonHeading();
    expect(pathname(view)).toBe(`/grammar/${TOPIC_ID}`);
    expect(screen.getByRole("heading", { level: 3, name: t("grammar.form") })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 3, name: t("grammar.whenToUse") })).toBeTruthy();
    expect(screen.getAllByText(heroFormula, { selector: "code" }).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("link", { name: t(group.titleKey) }));
    await screen.findByRole("heading", { level: 2, name: t(group.titleKey) });
    expect(pathname(view)).toBe(`/grammar/group/${group.id}`);
    fireEvent.click(screen.getByRole("link", { name: t("grammar.backGroups") }));
    expect(await screen.findByRole("heading", { level: 1, name: t("grammar.title") })).toBeTruthy();
    expect(pathname(view)).toBe("/grammar");
  });

  it("gives feedback on a wrong quick check, then shows the correct state and the lesson stop", async () => {
    const view = await openGrammar(`/grammar/${TOPIC_ID}`);
    await lessonHeading();
    expect(screen.queryByRole("heading", { name: t("grammar.enoughTitle") })).toBeNull();
    const input = screen.getByLabelText(t("grammar.typeAnswer"));
    fireEvent.change(input, { target: { value: "definitely wrong" } });
    fireEvent.click(screen.getByRole("button", { name: t("grammar.checkAnswer") }));
    const feedback = await answerFeedback();
    expect(within(feedback).getByText(t("grammar.notQuite"))).toBeTruthy();
    expect(within(feedback).getByText(quickCheck.answer)).toBeTruthy();
    expect(screen.getByRole("heading", { name: t("grammar.enoughTitle") })).toBeTruthy();
    await waitFor(() => expect(view.recorded.events.at(-1)).toMatchObject({ activity: "QUICK_CHECK", correct: false }));

    fireEvent.click(screen.getByRole("button", { name: t("common.tryAgain") }));
    const retry = screen.getByLabelText(t("grammar.typeAnswer")) as HTMLInputElement;
    expect(retry.disabled).toBe(false);
    fireEvent.change(retry, { target: { value: quickCheck.answer } });
    fireEvent.click(screen.getByRole("button", { name: t("grammar.checkAnswer") }));
    const right = await answerFeedback();
    expect(within(right).getByText(t("grammar.correct"))).toBeTruthy();
    expect(screen.queryByRole("button", { name: t("common.tryAgain") })).toBeNull();
    await waitFor(() => expect(view.recorded.events.at(-1)).toMatchObject({ activity: "QUICK_CHECK", correct: true }));
    expect(screen.getByRole("link", { name: t("grammar.practiceThis") }).getAttribute("href")).toBe(
      `/grammar/${TOPIC_ID}?tab=practice`,
    );
  });

  it("remembers the opened topic and offers to continue it on the index", async () => {
    const view = await openGrammar(`/grammar/${TOPIC_ID}`);
    await lessonHeading();
    await waitFor(() =>
      expect(JSON.parse(window.localStorage.getItem("vade.grammar.journey") ?? "{}")).toMatchObject({
        lastTopicId: TOPIC_ID,
      }),
    );
    await act(() => view.router.navigate("/grammar"));
    expect(await screen.findByRole("heading", { name: t("grammar.startContinueTitle") })).toBeTruthy();
    expect(screen.getByRole("link", { name: t("grammar.continueLesson") }).getAttribute("href")).toBe(
      `/grammar/${TOPIC_ID}`,
    );
    expect(grammarStartRecommendation({ lastTopicId: TOPIC_ID }).mode).toBe("continue");
  });

  it("falls back to the index for unknown topics and groups", async () => {
    const view = await openGrammar("/grammar/not-a-topic");
    expect(await screen.findByRole("heading", { level: 1, name: t("grammar.title") })).toBeTruthy();
    expect(pathname(view)).toBe("/grammar");
    await act(() => view.router.navigate("/grammar/group/nope"));
    expect(await screen.findByRole("heading", { level: 1, name: t("grammar.title") })).toBeTruthy();
    expect(pathname(view)).toBe("/grammar");
  });

  it("renders Vietnamese lesson text", async () => {
    await openGrammar(`/grammar/${TOPIC_ID}`, { locales: ["vi-VN"] });
    await lessonHeading();
    const mental = localizeGrammarValue(lesson.mentalModel, "vi");
    expect(mental).not.toBe(localizeGrammarValue(lesson.mentalModel, "en"));
    expect(screen.getByText(mental)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 3, name: vi.t("grammar.form") })).toBeTruthy();
  });
});

describe("Grammar practice", () => {
  it("scopes multiple choice to the topic, records practice events and finishes", async () => {
    const view = await openGrammar(`/grammar/${TOPIC_ID}?tab=practice`);
    const deck = grammarPracticeForTopic(TOPIC_ID);
    expect(deck.length).toBeGreaterThan(0);
    expect(
      await screen.findByRole("heading", { level: 2, name: t("grammar.contextPracticeTitle", { topic: topic.title }) }),
    ).toBeTruthy();
    expect(screen.getAllByRole("tab")[1]?.getAttribute("aria-selected")).toBe("true");

    for (const [position, item] of deck.entries()) {
      expect(
        await screen.findByText(t("grammar.practiceQuestion", { current: position + 1, total: deck.length })),
      ).toBeTruthy();
      const wrong = item.choices.find((choice) => choice !== item.answer);
      fireEvent.click(screen.getByRole("button", { name: position === 0 ? (wrong ?? item.answer) : item.answer }));
      const feedback = await answerFeedback();
      expect(within(feedback).getByText(position === 0 ? t("grammar.notQuite") : t("grammar.correct"))).toBeTruthy();
      const last = position === deck.length - 1;
      fireEvent.click(
        screen.getByRole("button", { name: last ? t("grammar.finishPractice") : t("grammar.nextQuestion") }),
      );
    }
    expect(await screen.findByRole("heading", { name: t("grammar.practiceCompleteTitle") })).toBeTruthy();

    const practice = view.recorded.events.filter((event) => event.domain === "GRAMMAR");
    expect(practice).toHaveLength(deck.length);
    expect(practice[0]).toMatchObject({
      domain: "GRAMMAR",
      activity: "MULTIPLE_CHOICE",
      target_key: TOPIC_ID,
      correct: false,
    });
    expect(practice[1]).toMatchObject({ target_key: TOPIC_ID, correct: true });
    expect(view.recorded.paths.some((path) => path.startsWith("/v1/reviews"))).toBe(false);

    fireEvent.click(screen.getByRole("link", { name: t("grammar.backLesson") }));
    await lessonHeading();
    expect(pathname(view)).toBe(`/grammar/${TOPIC_ID}`);
  });

  it("switches mode with the tabs, replacing the history entry", async () => {
    const view = await openGrammar("/grammar");
    await screen.findByRole("heading", { name: t("grammar.startNewTitle") });
    fireEvent.click(screen.getByRole("tab", { name: t("grammar.adaptivePractice") }));
    expect(await screen.findByRole("heading", { level: 2, name: t("grammar.practiceTitle") })).toBeTruthy();
    expect(view.router.state.location.search).toBe("?tab=practice");
    expect(screen.getByRole("link", { name: t("grammar.openMistakes") })).toBeTruthy();
  });

  it("shows the empty state for a topic without practice", async () => {
    const bare = GRAMMAR_TOPICS.find((item) => grammarLesson(item.id) && !grammarPracticeForTopic(item.id).length);
    if (!bare) throw new Error("fixture: every topic has practice");
    await openGrammar(`/grammar/${bare.id}?tab=practice`);
    expect(await screen.findByText(t("grammar.noContextPracticeTitle"))).toBeTruthy();
    expect(screen.getByRole("link", { name: t("grammar.backLesson") }).getAttribute("href")).toBe(
      `/grammar/${bare.id}`,
    );
  });
});

describe("Grammar production", () => {
  it("records a correct transformation as WRITING / GRAMMAR_TRANSFORM", async () => {
    const view = await openGrammar(`/grammar/${transform.topicId}?tab=produce`);
    const scoped = grammarTopic(transform.topicId);
    expect(
      await screen.findByRole("heading", {
        level: 2,
        name: t("grammar.contextProduceTitle", { topic: scoped?.title ?? "" }),
      }),
    ).toBeTruthy();
    // The first card of the scoped deck is the unranked first transform of this topic.
    const input = screen.getByLabelText(t("grammar.yourRewrite"));
    fireEvent.change(input, { target: { value: "totally off" } });
    fireEvent.click(screen.getByRole("button", { name: t("grammar.checkRewrite") }));
    expect(within(await answerFeedback()).getByText(t("grammar.notQuite"))).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: t("grammar.tryAgainRewrite") }));

    const retry = screen.getByLabelText(t("grammar.yourRewrite")) as HTMLTextAreaElement;
    expect(retry.disabled).toBe(false);
    expect(retry.value).toBe("");
    const source = screen.getByText(transform.source, { selector: "blockquote" });
    expect(source).toBeTruthy();
    fireEvent.change(retry, { target: { value: transform.answers[0] ?? "" } });
    fireEvent.click(screen.getByRole("button", { name: t("grammar.checkRewrite") }));
    expect(within(await answerFeedback()).getByText(t("grammar.correct"))).toBeTruthy();
    await waitFor(() =>
      expect(view.recorded.events.at(-1)).toMatchObject({
        domain: "WRITING",
        activity: "GRAMMAR_TRANSFORM",
        target_key: `transform:${transform.id}`,
        correct: true,
      }),
    );
    expect(view.recorded.paths.some((path) => path.startsWith("/v1/reviews"))).toBe(false);
  });
});
