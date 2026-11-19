import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "../../core/i18n/i18n";
import { DICTATION_DRILLS, MINIMAL_PAIR_DRILLS, SHADOWING_DRILLS } from "../../core/ipa/listening";
import {
  IPA_GROUPS,
  IPA_LISTEN_PRACTICE,
  IPA_READ_PRACTICE,
  IPA_SOUNDS,
  filterIPASounds,
  ipaSound,
  localizeIPAValue,
} from "../../core/ipa/map";
import { SPEAKING_PROMPTS } from "../../core/ipa/speaking";
import { fakeAuth, renderApp } from "../../test/fakePlatform";

const en = createI18n("en");
const t = (key: string, params?: Record<string, string | number>) => en.t(key, params);

interface Recorded {
  paths: string[];
  events: Record<string, unknown>[];
}

interface Options {
  locales?: string[];
  voice?: string;
  mistakes?: Partial<Record<"PRONUNCIATION" | "LISTENING" | "SPEAKING" | "GRAMMAR", unknown[]>>;
  recent?: unknown[];
}

async function openIpa(
  path: string,
  { locales = ["en-US"], voice = "en-GB", mistakes = {}, recent = [] }: Options = {},
) {
  const recorded: Recorded = { paths: [], events: [] };
  const { auth } = fakeAuth("signedIn");
  const view = renderApp(path, auth, locales, (requested, init) => {
    recorded.paths.push(requested);
    if (requested === "/v1/learning-preferences") return { preferred_pronunciation_locale: voice };
    if (requested === "/v1/home") return { recent };
    const domain = /^\/v1\/practice\/mistakes\?domain=(\w+)/.exec(requested)?.[1] as keyof typeof mistakes | undefined;
    if (domain) return { items: mistakes[domain] ?? [] };
    if (requested === "/v1/practice/events") {
      recorded.events.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      return {};
    }
    throw new Error(`unexpected ${requested}`);
  });
  await screen.findByRole("heading", { level: 1 });
  // The page shows a loading status until the voice preference (and the tab's evidence) has arrived.
  await waitFor(() => expect(document.querySelector('p.muted[role="status"]')).toBeNull());
  return { ...view, recorded };
}

interface Spoken {
  text: string;
  lang: string;
  rate: number;
}
let spoken: Spoken[] = [];

beforeEach(() => {
  spoken = [];
  class FakeUtterance {
    lang = "";
    rate = 1;
    constructor(readonly text: string) {}
  }
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
  vi.stubGlobal("speechSynthesis", {
    cancel: vi.fn(),
    speak: vi.fn((utterance: Spoken) =>
      spoken.push({ text: utterance.text, lang: utterance.lang, rate: utterance.rate }),
    ),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const search = (view: Awaited<ReturnType<typeof openIpa>>) => view.router.state.location.search;
const noReviews = (view: Awaited<ReturnType<typeof openIpa>>) =>
  expect(view.recorded.paths.filter((path) => path.startsWith("/v1/reviews"))).toEqual([]);
const feedback = (label: string) =>
  waitFor(() => {
    const found = screen.getAllByRole("status").find((el) => el.textContent?.includes(label));
    if (!found) throw new Error("no feedback yet");
    return found;
  });
const tab = (name: string) => screen.getByRole("tab", { name });

const contrastSound = IPA_SOUNDS.find((sound) => sound.contrast);
if (!contrastSound?.contrast) throw new Error("fixture sound with a contrast is missing");
const sound = contrastSound;
const firstExample = sound.examples[0];
if (!firstExample) throw new Error("fixture example is missing");

describe("IPA explorer", () => {
  it("renders the groups, narrows by filter and opens a focus panel with audio in the preferred voice", async () => {
    await openIpa("/ipa");
    for (const group of IPA_GROUPS) {
      expect(screen.getByRole("heading", { level: 3, name: localizeIPAValue(group.title, "en") })).toBeTruthy();
    }
    expect(screen.getByText(t("ipa.voiceNote", { locale: "en-GB" }))).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Open / })).toHaveLength(IPA_SOUNDS.length);

    fireEvent.click(screen.getByRole("button", { name: t("ipa.filter.consonants") }));
    expect(screen.getByRole("button", { name: t("ipa.filter.consonants") }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getAllByRole("button", { name: /^Open / })).toHaveLength(filterIPASounds("consonants").length);
    const vowelGroup = IPA_GROUPS.find((group) => group.type === "vowel");
    if (!vowelGroup) throw new Error("vowel group missing");
    expect(screen.queryByRole("heading", { level: 3, name: localizeIPAValue(vowelGroup.title, "en") })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: t("ipa.filter.all") }));
    expect(screen.queryByRole("article")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: t("ipa.openSound", { symbol: sound.symbol, word: firstExample.word }) }),
    );
    const focus = await screen.findByRole("article", { name: sound.symbol });
    expect(within(focus).getByRole("heading", { name: t("ipa.makeTheSound") })).toBeTruthy();
    expect(within(focus).getByText(localizeIPAValue(sound.cue, "en"))).toBeTruthy();
    expect(within(focus).getByRole("heading", { name: t("ipa.compareByEar") })).toBeTruthy();
    expect(within(focus).getByText(localizeIPAValue(sound.contrast?.note, "en"))).toBeTruthy();

    fireEvent.click(within(focus).getByRole("button", { name: (name) => name.startsWith(firstExample.word) }));
    expect(spoken).toEqual([{ text: firstExample.word, lang: "en-GB", rate: 1 }]);
    expect(screen.getByText(t("ipa.playing", { word: firstExample.word }))).toBeTruthy();

    fireEvent.click(
      within(focus).getByRole("button", {
        name: new RegExp(t("ipa.listenToWord", { word: sound.contrast?.word ?? "" })),
      }),
    );
    expect(spoken.at(-1)?.text).toBe(sound.contrast?.word);
  });

  it("switches tabs through ?tab= and localizes the focus text in Vietnamese", async () => {
    const view = await openIpa("/ipa", { locales: ["vi-VN"] });
    const vi = createI18n("vi");
    expect(screen.getByRole("heading", { level: 2, name: vi.t("ipa.mapTitle") })).toBeTruthy();
    expect(tab(vi.t("ipa.explore")).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(
      screen.getByRole("button", { name: vi.t("ipa.openSound", { symbol: sound.symbol, word: firstExample.word }) }),
    );
    const focus = await screen.findByRole("article", { name: sound.symbol });
    expect(within(focus).getByText(localizeIPAValue(sound.cue, "vi"))).toBeTruthy();
    expect(within(focus).getByText(localizeIPAValue(sound.contrast?.note, "vi"))).toBeTruthy();

    fireEvent.click(tab(vi.t("ipa.practice")));
    await screen.findByRole("heading", { level: 2, name: vi.t("ipa.practiceTitle") });
    expect(search(view)).toBe("?tab=practice");
    expect(tab(vi.t("ipa.practice")).getAttribute("aria-selected")).toBe("true");
    expect(tab(vi.t("ipa.explore")).getAttribute("aria-selected")).toBe("false");

    fireEvent.click(tab(vi.t("ipa.listeningLab")));
    await screen.findByRole("heading", { level: 2, name: vi.t("listening.title") });
    expect(search(view)).toBe("?tab=listening");
    fireEvent.click(tab(vi.t("ipa.speaking")));
    await screen.findByRole("heading", { level: 2, name: vi.t("speaking.title") });
    expect(search(view)).toBe("?tab=speaking");
    fireEvent.click(tab(vi.t("ipa.explore")));
    await screen.findByRole("heading", { level: 2, name: vi.t("ipa.mapTitle") });
    expect(search(view)).toBe("?tab=explore");
  });

  it("falls back to the explorer for an unknown tab", async () => {
    await openIpa("/ipa?tab=nonsense");
    expect(await screen.findByRole("heading", { level: 2, name: t("ipa.mapTitle") })).toBeTruthy();
  });

  it("says audio is unavailable when speechSynthesis is missing", async () => {
    vi.stubGlobal("speechSynthesis", undefined);
    await openIpa("/ipa");
    fireEvent.click(
      screen.getByRole("button", { name: t("ipa.openSound", { symbol: sound.symbol, word: firstExample.word }) }),
    );
    const focus = await screen.findByRole("article", { name: sound.symbol });
    fireEvent.click(within(focus).getByRole("button", { name: (name) => name.startsWith(firstExample.word) }));
    expect(screen.getByText(t("ipa.audioUnavailable"))).toBeTruthy();
    expect(spoken).toEqual([]);
  });
});

describe("IPA practice", () => {
  const first = IPA_LISTEN_PRACTICE[0];
  const read = IPA_READ_PRACTICE[0];
  if (!first || !read) throw new Error("fixture challenges are missing");
  const symbolOf = (id: string) => ipaSound(id)?.symbol ?? id;

  it("records a pronunciation event, shows feedback, advances and never calls reviews", async () => {
    const view = await openIpa("/ipa?tab=practice");
    expect(
      await screen.findByText(t("ipa.questionOf", { current: 1, total: IPA_LISTEN_PRACTICE.length })),
    ).toBeTruthy();
    expect(screen.getByText(t("ipa.sessionScore", { correct: 0, answered: 0 }))).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: t("ipa.playWord") }));
    expect(spoken).toEqual([{ text: first.word, lang: "en-GB", rate: 1 }]);

    fireEvent.click(screen.getByRole("button", { name: symbolOf(first.answerId) }));
    const result = await feedback(t("ipa.correct"));
    expect(result.textContent).toContain(`${first.word} ${first.ipa}`);
    await waitFor(() => expect(view.recorded.events).toHaveLength(1));
    expect(view.recorded.events[0]).toMatchObject({
      domain: "PRONUNCIATION",
      activity: "LISTEN_CHOOSE",
      target_key: first.answerId,
      contrast_key: first.contrastId,
      correct: true,
      metadata: { word: first.word },
    });
    expect(screen.getByText(t("ipa.sessionScore", { correct: 1, answered: 1 }))).toBeTruthy();
    expect(screen.getByRole("button", { name: symbolOf(first.answerId) }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: t("ipa.listenAgain") })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: new RegExp(t("ipa.nextQuestion")) }));
    expect(
      await screen.findByText(t("ipa.questionOf", { current: 2, total: IPA_LISTEN_PRACTICE.length })),
    ).toBeTruthy();
    expect(screen.queryByText(t("ipa.correct"))).toBeNull();
    noReviews(view);
  });

  it("records a wrong answer as incorrect", async () => {
    const view = await openIpa("/ipa?tab=practice");
    const wrong = first.choices.find((id) => id !== first.answerId);
    if (!wrong) throw new Error("fixture needs a distractor");
    fireEvent.click(await screen.findByRole("button", { name: symbolOf(wrong) }));
    await feedback(t("ipa.notQuite"));
    await waitFor(() => expect(view.recorded.events).toHaveLength(1));
    expect(view.recorded.events[0]).toMatchObject({ target_key: first.answerId, correct: false });
    expect(screen.getByText(t("ipa.sessionScore", { correct: 0, answered: 1 }))).toBeTruthy();
    noReviews(view);
  });

  it("puts challenges with recent pronunciation mistakes first", async () => {
    const target = IPA_LISTEN_PRACTICE[2];
    if (!target) throw new Error("fixture challenge is missing");
    await openIpa("/ipa?tab=practice", {
      mistakes: {
        PRONUNCIATION: [
          { domain: "PRONUNCIATION", target_key: target.answerId, attempts: 3, mistakes: 3, recent_wrong: 2 },
        ],
      },
    });
    fireEvent.click(await screen.findByRole("button", { name: t("ipa.playWord") }));
    expect(spoken[0]?.text).toBe(target.word);
  });

  it("reads IPA in its own mode without recording a pronunciation event", async () => {
    const view = await openIpa("/ipa?tab=practice");
    fireEvent.click(await screen.findByRole("tab", { name: t("ipa.readIPA") }));
    expect(await screen.findByText(read.prompt)).toBeTruthy();
    expect(screen.getByText(t("ipa.questionOf", { current: 1, total: IPA_READ_PRACTICE.length }))).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: read.answer }));
    const result = await feedback(t("ipa.correct"));
    expect(result.textContent).toContain(t("ipa.readResultCopy"));
    fireEvent.click(within(result).getByRole("button", { name: new RegExp(t("ipa.listen")) }));
    expect(spoken.at(-1)?.text).toBe(read.answer);
    expect(view.recorded.events).toEqual([]);
    noReviews(view);
  });
});

describe("Listening lab", () => {
  const pair = MINIMAL_PAIR_DRILLS[0];
  const dictation = DICTATION_DRILLS[0];
  const shadow = SHADOWING_DRILLS[0];
  if (!pair || !dictation || !shadow) throw new Error("fixture drills are missing");

  it("records a LISTENING pair event and shows feedback", async () => {
    const view = await openIpa("/ipa?tab=listening");
    expect(
      await screen.findByText(t("listening.question", { current: 1, total: MINIMAL_PAIR_DRILLS.length })),
    ).toBeTruthy();
    expect(tab(t("listening.minimalPairs")).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: t("listening.play") }));
    expect(spoken).toEqual([{ text: pair.answer, lang: "en-GB", rate: 1 }]);

    const wrong = pair.left.word === pair.answer ? pair.right : pair.left;
    fireEvent.click(screen.getByRole("button", { name: `${wrong.word} ${wrong.ipa}` }));
    const result = await feedback(t("listening.notQuite"));
    expect(within(result).getByRole("button", { name: t("listening.next") })).toBeTruthy();
    await waitFor(() => expect(view.recorded.events).toHaveLength(1));
    expect(view.recorded.events[0]).toMatchObject({
      domain: "LISTENING",
      activity: "MINIMAL_PAIR",
      target_key: `pair:${pair.id}`,
      correct: false,
      metadata: { drill_id: pair.id },
    });
    expect(screen.getByText(t("listening.session", { correct: 0, answered: 1 }))).toBeTruthy();

    fireEvent.click(within(result).getByRole("button", { name: t("listening.next") }));
    expect(
      await screen.findByText(t("listening.question", { current: 2, total: MINIMAL_PAIR_DRILLS.length })),
    ).toBeTruthy();
    noReviews(view);
  });

  it("shows the missed words of a partly correct dictation and records a correct one", async () => {
    const view = await openIpa("/ipa?tab=listening");
    fireEvent.click(await screen.findByRole("tab", { name: t("listening.dictation") }));
    const box = await screen.findByLabelText(t("listening.yourSentence"));
    fireEvent.click(screen.getByRole("button", { name: t("listening.playSentence") }));
    expect(spoken.at(-1)?.text).toBe(dictation.sentence);

    fireEvent.change(box, { target: { value: "she works office fridays" } });
    fireEvent.click(screen.getByRole("button", { name: t("listening.checkDictation") }));
    const result = await feedback(t("listening.notQuite"));
    const tokens = within(within(result).getByRole("group", { name: t("listening.dictationCompare") }));
    for (const missed of ["at", "the", "on"]) expect(tokens.getByText(missed).className).toContain("tokenMiss");
    for (const kept of ["she", "works", "office", "fridays"])
      expect(tokens.getByText(kept).className).toContain("tokenMatch");
    expect(result.textContent).toContain(dictation.sentence);
    await waitFor(() => expect(view.recorded.events).toHaveLength(1));
    expect(view.recorded.events[0]).toMatchObject({
      domain: "LISTENING",
      activity: "DICTATION",
      target_key: `dictation:${dictation.skill}`,
      correct: false,
    });
    expect(screen.queryByRole("button", { name: t("listening.checkDictation") })).toBeNull();

    fireEvent.click(within(result).getByRole("button", { name: t("listening.next") }));
    const second = DICTATION_DRILLS[1];
    if (!second) throw new Error("fixture drill is missing");
    const next = await screen.findByLabelText(t("listening.yourSentence"));
    expect((next as HTMLTextAreaElement).value).toBe("");
    fireEvent.change(next, { target: { value: second.sentence.toUpperCase() } });
    fireEvent.click(screen.getByRole("button", { name: t("listening.checkDictation") }));
    const exact = await feedback(t("listening.dictationExact"));
    expect(exact.textContent).toContain(t("listening.correct"));
    await waitFor(() => expect(view.recorded.events).toHaveLength(2));
    expect(view.recorded.events[1]).toMatchObject({ activity: "DICTATION", correct: true });
    expect(screen.getByText(t("listening.session", { correct: 1, answered: 2 }))).toBeTruthy();
    noReviews(view);
  });

  it("walks shadowing, replays slowly and records the self-check", async () => {
    const view = await openIpa("/ipa?tab=listening");
    fireEvent.click(await screen.findByRole("tab", { name: t("listening.shadowing") }));
    expect(await screen.findByRole("heading", { name: t("listening.listenFirst") })).toBeTruthy();
    expect(screen.getByText(t("listening.shadowStep", { current: 1 }))).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: t("listening.normalSpeed") }));
    fireEvent.click(screen.getByRole("button", { name: t("listening.slowSpeed") }));
    expect(spoken.map((item) => item.text)).toEqual([shadow.sentence, shadow.sentence]);
    expect(spoken[0]?.rate).toBe(1);
    expect(spoken[1]?.rate).toBeLessThan(1);
    expect(spoken[1]?.lang).toBe("en-GB");

    fireEvent.click(screen.getByRole("button", { name: t("listening.revealChunks") }));
    const chunks = screen.getByRole("group", { name: t("listening.thoughtGroups") });
    for (const chunk of shadow.chunks) expect(within(chunks).getByText(chunk)).toBeTruthy();
    expect(screen.getByRole("heading", { name: t("listening.copyRhythm") })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: t("listening.iRepeated") }));
    expect(screen.getByRole("heading", { name: t("listening.selfCheck") })).toBeTruthy();
    expect(view.recorded.events).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: t("listening.stillHard") }));
    await feedback(t("listening.keepContrast"));
    await waitFor(() => expect(view.recorded.events).toHaveLength(1));
    expect(view.recorded.events[0]).toMatchObject({
      domain: "LISTENING",
      activity: "SHADOWING_SELF_CHECK",
      target_key: `shadow:${shadow.id}`,
      correct: false,
    });
    fireEvent.click(screen.getByRole("button", { name: t("listening.next") }));
    expect(await screen.findByRole("heading", { name: t("listening.listenFirst") })).toBeTruthy();
    expect(screen.queryByRole("group", { name: t("listening.thoughtGroups") })).toBeNull();
    noReviews(view);
  });

  it("puts drills with recent listening mistakes first", async () => {
    const target = MINIMAL_PAIR_DRILLS[3];
    if (!target) throw new Error("fixture drill is missing");
    await openIpa("/ipa?tab=listening", {
      mistakes: {
        LISTENING: [
          { domain: "LISTENING", target_key: `pair:${target.id}`, attempts: 2, mistakes: 2, recent_wrong: 2 },
        ],
      },
    });
    fireEvent.click(await screen.findByRole("button", { name: t("listening.play") }));
    expect(spoken[0]?.text).toBe(target.answer);
  });

  it("says audio is unavailable without speechSynthesis", async () => {
    vi.stubGlobal("speechSynthesis", undefined);
    await openIpa("/ipa?tab=listening");
    fireEvent.click(await screen.findByRole("button", { name: t("listening.play") }));
    expect(screen.getByText(t("ipa.audioUnavailable"))).toBeTruthy();
  });
});

describe("Speaking practice", () => {
  const prompt = SPEAKING_PROMPTS[0];
  if (!prompt) throw new Error("fixture prompt is missing");
  const recent = [
    { display_text: "resilient" },
    { display_text: "Resilient" },
    { text: "mitigate" },
    { display_text: "third" },
  ];
  const rubric = (legend: string, answer: string) =>
    fireEvent.click(within(screen.getByRole("group", { name: legend })).getByRole("radio", { name: answer }));

  it("plans, counts down, self-checks and records a SPEAKING event", async () => {
    const view = await openIpa("/ipa?tab=speaking", { recent });
    expect(await screen.findByRole("heading", { level: 3, name: prompt.question.en })).toBeTruthy();
    expect(screen.getByText(prompt.grammarCue)).toBeTruthy();
    for (const cue of prompt.cues) expect(screen.getByText(cue.en)).toBeTruthy();
    const words = screen.getByText(t("speaking.optionalWords")).parentElement;
    expect(Array.from(words?.querySelectorAll("strong") ?? []).map((el) => el.textContent)).toEqual([
      "resilient",
      "mitigate",
    ]);

    fireEvent.click(screen.getByText(t("speaking.needModel")));
    expect(screen.getByText(prompt.model)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: t("speaking.hearModel") }));
    expect(spoken).toEqual([{ text: prompt.model, lang: "en-GB", rate: 0.92 }]);
    expect(screen.getByText(t("speaking.modelPlaying"))).toBeTruthy();

    vi.useFakeTimers();
    const started = vi.spyOn(globalThis, "setInterval");
    const cleared = vi.spyOn(globalThis, "clearInterval");
    fireEvent.click(screen.getByRole("button", { name: t("speaking.start") }));
    const timer = screen.getByRole("timer", { name: t("speaking.timeRemaining") });
    expect(timer.textContent).toBe("00:45");
    expect(screen.getByRole("heading", { level: 3, name: prompt.question.en })).toBeTruthy();
    expect(started).toHaveBeenCalledTimes(1);
    act(() => void vi.advanceTimersByTime(3000));
    expect(timer.textContent).toBe("00:42");
    act(() => void vi.advanceTimersByTime(60_000));
    expect(timer.textContent).toBe("00:00");
    expect(cleared).toHaveBeenCalledWith(started.mock.results[0]?.value);

    act(() => {
      fireEvent.click(screen.getByRole("button", { name: t("speaking.finished") }));
    });
    vi.useRealTimers();
    expect(screen.queryByRole("timer")).toBeNull();
    expect(screen.getByRole("heading", { name: t("speaking.selfCheckTitle") })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: t("speaking.finishCheck") }));
    expect(screen.getByRole("alert").textContent).toBe(t("speaking.answerAll"));
    expect(view.recorded.events).toEqual([]);

    rubric(t("speaking.checkTarget"), t("speaking.yes"));
    rubric(t("speaking.checkExample"), t("speaking.notYet"));
    rubric(t("speaking.checkFlow"), t("speaking.yes"));
    fireEvent.click(screen.getByRole("button", { name: t("speaking.finishCheck") }));
    expect(await screen.findByRole("heading", { name: t("speaking.retryTitle") })).toBeTruthy();
    expect(screen.getByText(t("speaking.gap.example"))).toBeTruthy();
    expect(screen.queryByText(t("speaking.gap.target"))).toBeNull();
    await waitFor(() => expect(view.recorded.events).toHaveLength(1));
    expect(view.recorded.events[0]).toMatchObject({
      domain: "SPEAKING",
      activity: "GUIDED_SPEAKING_SELF_CHECK",
      target_key: `speak:${prompt.id}`,
      contrast_key: prompt.grammarTarget,
      correct: false,
      metadata: { prompt_id: prompt.id, used_target: true, used_example: false, kept_flow: true },
    });
    expect(screen.getByText(t("speaking.storageNote"))).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: t("speaking.repeatPrompt") }));
    expect(await screen.findByRole("heading", { level: 3, name: prompt.question.en })).toBeTruthy();
    noReviews(view);
  });

  it("clears the timer on unmount and records an all-clear attempt, then moves to the next prompt", async () => {
    const view = await openIpa("/ipa?tab=speaking");
    await screen.findByRole("heading", { level: 3, name: prompt.question.en });
    expect(screen.queryByText(t("speaking.optionalWords"))).toBeNull();
    vi.useFakeTimers();
    const started = vi.spyOn(globalThis, "setInterval");
    const cleared = vi.spyOn(globalThis, "clearInterval");
    fireEvent.click(screen.getByRole("button", { name: t("speaking.start") }));
    expect(started).toHaveBeenCalledTimes(1);
    expect(cleared).not.toHaveBeenCalled();
    act(() => view.unmount());
    expect(cleared).toHaveBeenCalledWith(started.mock.results[0]?.value);
    vi.useRealTimers();

    const again = await openIpa("/ipa?tab=speaking");
    fireEvent.click(await screen.findByRole("button", { name: t("speaking.start") }));
    fireEvent.click(screen.getByRole("button", { name: t("speaking.finished") }));
    for (const legend of [t("speaking.checkTarget"), t("speaking.checkExample"), t("speaking.checkFlow")]) {
      rubric(legend, t("speaking.yes"));
    }
    fireEvent.click(screen.getByRole("button", { name: t("speaking.finishCheck") }));
    expect(await screen.findByRole("heading", { name: t("speaking.clearTitle") })).toBeTruthy();
    await waitFor(() => expect(again.recorded.events).toHaveLength(1));
    expect(again.recorded.events[0]).toMatchObject({ correct: true });
    fireEvent.click(screen.getByRole("button", { name: t("speaking.nextPrompt") }));
    const second = SPEAKING_PROMPTS[1];
    if (!second) throw new Error("fixture prompt is missing");
    expect(await screen.findByRole("heading", { level: 3, name: second.question.en })).toBeTruthy();
    noReviews(again);
  });

  it("ranks prompts by grammar mistakes and shows Vietnamese prompt text", async () => {
    const target = SPEAKING_PROMPTS[1];
    if (!target) throw new Error("fixture prompt is missing");
    await openIpa("/ipa?tab=speaking", {
      locales: ["vi-VN"],
      mistakes: {
        GRAMMAR: [{ domain: "GRAMMAR", target_key: target.grammarTarget, attempts: 3, mistakes: 3, recent_wrong: 2 }],
      },
    });
    expect(await screen.findByRole("heading", { level: 3, name: target.question.vi })).toBeTruthy();
  });

  it("says audio is unavailable without speechSynthesis", async () => {
    vi.stubGlobal("speechSynthesis", undefined);
    await openIpa("/ipa?tab=speaking");
    fireEvent.click(await screen.findByText(t("speaking.needModel")));
    fireEvent.click(screen.getByRole("button", { name: t("speaking.hearModel") }));
    expect(screen.getByText(t("ipa.audioUnavailable"))).toBeTruthy();
  });
});
