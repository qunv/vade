import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../core/api/errors";
import { createI18n } from "../../core/i18n/i18n";
import { fakeAuth, renderApp, type ApiHandler } from "../../test/fakePlatform";

const en = createI18n("en");
const t = (key: string) => en.t(key);

interface Recorded {
  previews: string[];
  captures: Record<string, unknown>[];
  libraryLoads: number;
}

function api(options: { capture?: () => unknown } = {}): { handler: ApiHandler; recorded: Recorded } {
  const recorded: Recorded = { previews: [], captures: [], libraryLoads: 0 };
  const handler: ApiHandler = (path, init) => {
    if (path.startsWith("/v1/library")) {
      recorded.libraryLoads += 1;
      return { items: [], total: 0 };
    }
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    if (path === "/v1/vocabulary/senses/preview") {
      recorded.previews.push(String(body.text));
      return {
        meanings: [
          {
            position: 1,
            part_of_speech: "adjective",
            meaning_text: "kiên cường",
            definition_en: "able to recover",
            recommended: true,
          },
          {
            position: 2,
            part_of_speech: "adjective",
            meaning_text: "đàn hồi",
            definition_en: "springing back",
            synonyms: ["elastic"],
            source_name: "wiktionary",
          },
        ],
      };
    }
    if (path === "/v1/vocabulary/captures") {
      recorded.captures.push(body);
      return options.capture ? options.capture() : { card_id: "c1" };
    }
    throw new Error(`unexpected ${path}`);
  };
  return { handler, recorded };
}

/** The dialog's submit button (the page's own "Save word" opener comes first). */
function submitButton(): HTMLElement {
  const button = screen.getAllByRole("button", { name: t("capture.saveWord") }).at(-1);
  if (!button) throw new Error("submit button not found");
  return button;
}

async function openDialog() {
  fireEvent.click(await screen.findByRole("button", { name: t("capture.saveWord") }));
  return screen.getByRole("dialog", { name: t("capture.worthRemembering") });
}

describe("Save word", () => {
  it("suggests senses after typing pauses and saves the chosen one", async () => {
    const { handler, recorded } = api();
    const { auth } = fakeAuth("signedIn");
    renderApp("/library", auth, ["en-US"], handler);
    await openDialog();
    fireEvent.change(screen.getByLabelText(t("capture.wordOrPhrase")), { target: { value: "resilient" } });
    expect(screen.getByText(t("capture.lookingUp"))).toBeInTheDocument();
    const second = await screen.findByRole("radio", { name: /đàn hồi/ });
    expect(screen.getByRole("radio", { name: /kiên cường/ })).toBeChecked();
    expect(recorded.previews).toEqual(["resilient"]);
    expect(screen.getByRole("link", { name: "Wiktionary" })).toHaveAttribute("href", "https://vi.wiktionary.org/");
    fireEvent.click(second);

    const loadsBefore = recorded.libraryLoads;
    await act(async () => fireEvent.click(submitButton()));
    await waitFor(() => expect(recorded.captures).toHaveLength(1));
    expect(recorded.captures[0]).toMatchObject({
      text: "resilient",
      source_type: "MANUAL",
      metadata: { capture_surface: "web_manual", preferred_sense: { position: 2, definition_en: "springing back" } },
    });
    expect(await screen.findByText(t("capture.saved"))).toBeInTheDocument();
    expect(screen.getByLabelText(t("capture.wordOrPhrase"))).toHaveValue("");
    await waitFor(() => expect(recorded.libraryLoads).toBeGreaterThan(loadsBefore));
  });

  it("does not look up phrases and saves the personal meaning", async () => {
    const { handler, recorded } = api();
    const { auth } = fakeAuth("signedIn");
    renderApp("/library", auth, ["en-US"], handler);
    await openDialog();
    fireEvent.change(screen.getByLabelText(t("capture.wordOrPhrase")), { target: { value: "take off" } });
    fireEvent.click(screen.getByText(t("capture.addMeaningOrNote")));
    fireEvent.change(screen.getByLabelText(t("capture.personalMeaning")), { target: { value: "cất cánh" } });
    await act(async () => fireEvent.click(submitButton()));
    await waitFor(() => expect(recorded.captures).toHaveLength(1));
    expect(recorded.previews).toEqual([]);
    expect(recorded.captures[0]).toMatchObject({ text: "take off", item_type: "PHRASE", custom_meaning: "cất cánh" });
    expect(recorded.captures[0]?.metadata).not.toHaveProperty("preferred_sense");
  });

  it("says when a capture is only saved locally", async () => {
    const { handler } = api({
      capture: () => {
        throw new ApiError({ code: "CLIENT_NETWORK_ERROR" });
      },
    });
    const { auth } = fakeAuth("signedIn");
    renderApp("/library", auth, ["en-US"], handler);
    await openDialog();
    fireEvent.change(screen.getByLabelText(t("capture.wordOrPhrase")), { target: { value: "take off" } });
    await act(async () => fireEvent.click(submitButton()));
    expect(await screen.findByText(t("capture.savedPending"))).toBeInTheDocument();
  });

  it("keeps the text and explains a rejected capture", async () => {
    const { handler } = api({
      capture: () => {
        throw new ApiError({ code: "VOCAB_INVALID_CAPTURE", status: 400 });
      },
    });
    const { auth } = fakeAuth("signedIn");
    renderApp("/library", auth, ["en-US"], handler);
    await openDialog();
    fireEvent.change(screen.getByLabelText(t("capture.wordOrPhrase")), { target: { value: "take off" } });
    await act(async () => fireEvent.click(submitButton()));
    expect(await screen.findByRole("alert")).toHaveTextContent(en.t("errors.vocabInvalidCapture"));
    expect(screen.getByLabelText(t("capture.wordOrPhrase"))).toHaveValue("take off");
    expect(screen.queryByText(t("capture.saved"))).toBeNull();
  });
});
