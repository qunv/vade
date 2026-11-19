import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createI18n } from "../../core/i18n/i18n";
import { fakeAuth, renderApp } from "../../test/fakePlatform";

const en = createI18n("en");

describe("Practice again", () => {
  it("groups misses by skill, most urgent first, with practice links", async () => {
    const { auth } = fakeAuth("signedIn");
    const { router } = renderApp("/mistakes", auth, ["en-US"], (path) => {
      if (path.startsWith("/v1/practice/mistakes")) {
        return {
          items: [
            { domain: "GRAMMAR", target_key: "present-perfect", mistakes: 1, attempts: 5, accuracy: 0.8 },
            {
              domain: "LISTENING",
              target_key: "pair:i-short-i-long",
              mistakes: 3,
              attempts: 4,
              recent_wrong: 2,
              accuracy: 0.25,
            },
            {
              domain: "GRAMMAR",
              target_key: "past-simple",
              contrast_key: "present-perfect",
              mistakes: 4,
              attempts: 5,
              recent_wrong: 3,
              accuracy: 0.2,
            },
          ],
        };
      }
      return {};
    });
    expect(await screen.findByRole("heading", { level: 1, name: en.t("mistakes.title") })).toBeInTheDocument();
    const grammar = screen.getByRole("region", { name: en.t("mistakes.groupTitle", { count: 2 }) });
    const cards = within(grammar).getAllByRole("article");
    expect(cards[0]).toHaveTextContent("20%");
    expect(within(grammar).getByText(/^Often contrasted with/)).toBeInTheDocument();
    expect(screen.getByText(/ship\/sheep/)).toBeInTheDocument();
    fireEvent.click(within(cards[1] ?? grammar).getByRole("link", { name: en.t("mistakes.practiceAgain") }));
    await waitFor(() =>
      expect(router.state.location.pathname + router.state.location.search).toBe("/grammar?tab=practice"),
    );
  });

  it("celebrates an empty list and suggests practice", async () => {
    const { auth } = fakeAuth("signedIn");
    renderApp("/mistakes", auth, ["en-US"], () => ({ items: [] }));
    expect(await screen.findByText(en.t("mistakes.emptyTitle"))).toBeInTheDocument();
    expect(screen.getByRole("link", { name: en.t("mistakes.practiceIPA") })).toHaveAttribute("href", "/ipa");
  });
});
