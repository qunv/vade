import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../core/api/errors";
import { createI18n } from "../../core/i18n/i18n";
import { emptyOutbox, invalidCredentials, renderPopup, signedInStatus, signedOutStatus } from "../../test/fakePopup";

const en = createI18n("en");
const t = (key: string, params?: Record<string, string | number>) => en.t(key, params);

const signedIn = { "auth.status": () => signedInStatus };

function signInAs(view: ReturnType<typeof renderPopup>) {
  fireEvent.change(screen.getByLabelText(t("auth.email")), { target: { value: "ann@example.com" } });
  fireEvent.change(screen.getByLabelText(t("auth.password")), { target: { value: "secret1" } });
  fireEvent.click(screen.getByRole("button", { name: t("auth.signIn") }));
  return view;
}

describe("popup signed out", () => {
  it("renders the sign-in card and signs in through the worker", async () => {
    let authenticated = false;
    const view = renderPopup({
      handlers: {
        "auth.status": () => (authenticated ? signedInStatus : signedOutStatus),
        "auth.signin": () => {
          authenticated = true;
          return signedInStatus;
        },
      },
    });
    expect(await screen.findByRole("heading", { name: t("auth.saveWhileReading") })).toBeInTheDocument();
    signInAs(view);
    expect(await screen.findByRole("heading", { name: t("capture.worthRemembering") })).toBeInTheDocument();
    expect(view.sentOf("auth.signin")).toEqual([{ email: "ann@example.com", password: "secret1" }]);
    expect(screen.getByText(t("auth.signedIn"))).toBeInTheDocument();
  });

  it("shows the display name only when creating an account, then returns to sign in", async () => {
    const view = renderPopup({ handlers: { "auth.signup": () => ({}) } });
    await screen.findByRole("heading", { name: t("auth.saveWhileReading") });
    expect(screen.queryByLabelText(t("auth.displayName"))).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t("auth.createAccount") }));
    fireEvent.change(screen.getByLabelText(t("auth.displayName")), { target: { value: "Ann" } });
    fireEvent.change(screen.getByLabelText(t("auth.email")), { target: { value: "ann@example.com" } });
    const password = screen.getByLabelText(t("auth.password"));
    expect(password).toHaveAttribute("minlength", "6");
    fireEvent.change(password, { target: { value: "secret1" } });
    fireEvent.click(screen.getAllByRole("button", { name: t("auth.createAccount") })[0] as HTMLElement);
    expect(await screen.findByText(t("auth.accountCreated"))).toBeInTheDocument();
    expect(view.sentOf("auth.signup")).toEqual([{ displayName: "Ann", email: "ann@example.com", password: "secret1" }]);
    expect(screen.queryByLabelText(t("auth.displayName"))).not.toBeInTheDocument();
    expect(screen.getByLabelText(t("auth.password"))).toHaveValue("");
  });

  it("shows the localized error for invalid credentials and clears the password", async () => {
    const view = renderPopup({ handlers: { "auth.signin": invalidCredentials } });
    await screen.findByRole("heading", { name: t("auth.saveWhileReading") });
    signInAs(view);
    expect(await screen.findByText(t("errors.authInvalidCredentials"))).toBeInTheDocument();
    expect(screen.getByLabelText(t("auth.password"))).toHaveValue("");
  });

  it("offers only the SSO providers the server enables", async () => {
    const view = renderPopup({
      handlers: {
        "auth.sso.providers": () => ({ google: true, apple: false }),
        "auth.sso.signin": () => signedInStatus,
      },
    });
    const google = await screen.findByRole("button", { name: t("auth.continueGoogle") });
    expect(screen.queryByRole("button", { name: t("auth.continueApple") })).not.toBeInTheDocument();
    fireEvent.click(google);
    expect(await screen.findByRole("heading", { name: t("capture.worthRemembering") })).toBeInTheDocument();
    expect(view.sentOf("auth.sso.signin")).toEqual([{ provider: "google" }]);
  });

  it("hides the SSO block when no provider is enabled", async () => {
    renderPopup();
    await screen.findByRole("heading", { name: t("auth.saveWhileReading") });
    expect(screen.queryByText(t("auth.orContinueWith"))).not.toBeInTheDocument();
  });
});

describe("popup web links", () => {
  it.each([
    [() => screen.getByRole("button", { name: t("popup.openTodayA11y") }), "/home"],
    [() => screen.getByRole("button", { name: new RegExp(t("study.title")) }), "/review"],
    [() => screen.getByRole("button", { name: new RegExp(t("library.title")) }), "/library"],
  ])("opens the web app through the handoff and closes the popup (%#)", async (button, next) => {
    const view = renderPopup({ handlers: signedIn });
    await screen.findByRole("heading", { name: t("capture.worthRemembering") });
    fireEvent.click(button());
    await waitFor(() => expect(view.closeWindow).toHaveBeenCalledTimes(1));
    expect(view.sentOf("web.open")).toEqual([{ next }]);
  });

  it("keeps the popup open and shows the error when the handoff fails", async () => {
    const view = renderPopup({
      handlers: {
        ...signedIn,
        "web.open": () => {
          throw new ApiError({ status: 0, code: "CLIENT_NETWORK_ERROR" });
        },
      },
    });
    await screen.findByRole("heading", { name: t("capture.worthRemembering") });
    fireEvent.click(screen.getByRole("button", { name: t("popup.openTodayA11y") }));
    expect(await screen.findByText(t("errors.network"))).toBeInTheDocument();
    expect(view.closeWindow).not.toHaveBeenCalled();
  });

  it("signs out through the worker", async () => {
    renderPopup({ handlers: { ...signedIn, "auth.signout": () => ({}) } });
    await screen.findByRole("heading", { name: t("capture.worthRemembering") });
    fireEvent.click(screen.getByRole("button", { name: t("auth.signOut") }));
    expect(await screen.findByRole("heading", { name: t("auth.saveWhileReading") })).toBeInTheDocument();
    expect(screen.getByText(t("auth.signedOut"))).toBeInTheDocument();
  });
});

const senses = [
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
];

describe("popup capture", () => {
  async function typeWord(word: string) {
    await screen.findByRole("heading", { name: t("capture.worthRemembering") });
    fireEvent.change(screen.getByLabelText(t("capture.wordOrPhrase")), { target: { value: word } });
  }
  const save = () => fireEvent.click(screen.getByRole("button", { name: t("capture.saveWord") }));

  it("previews senses after typing pauses and sends the chosen sense", async () => {
    const view = renderPopup({
      handlers: { ...signedIn, "capture.senses.preview": () => senses, "capture.manual": () => ({ outcome: "sent" }) },
    });
    await typeWord("resilient");
    expect(await screen.findByText("đàn hồi")).toBeInTheDocument();
    expect(view.sentOf("capture.senses.preview")).toEqual([{ text: "resilient" }]);
    expect(screen.getByRole("link", { name: "CC BY-SA 4.0" })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(/đàn hồi/));
    fireEvent.change(screen.getByLabelText(t("capture.personalMeaning")), { target: { value: "bounces back" } });
    save();
    expect(await screen.findByText(t("capture.saved"))).toBeInTheDocument();
    expect(view.sentOf("capture.manual")).toEqual([
      {
        capture: {
          text: "resilient",
          customMeaning: "bounces back",
          personalNote: "",
          preferredSense: { position: 2, part_of_speech: "adjective", definition_en: "springing back" },
        },
      },
    ]);
    expect(screen.getByLabelText(t("capture.wordOrPhrase"))).toHaveValue("");
  });

  it("does not look up phrases and saves without a sense", async () => {
    const view = renderPopup({ handlers: { ...signedIn, "capture.manual": () => ({ outcome: "sent" }) } });
    await typeWord("break the ice");
    save();
    expect(await screen.findByText(t("capture.saved"))).toBeInTheDocument();
    expect(view.sentOf("capture.senses.preview")).toEqual([]);
    expect(view.sentOf("capture.manual")).toMatchObject([{ capture: { text: "break the ice", preferredSense: null } }]);
  });

  it("explains a capture saved offline", async () => {
    renderPopup({ handlers: { ...signedIn, "capture.manual": () => ({ outcome: "pending" }) } });
    await typeWord("go");
    save();
    expect(await screen.findByText(t("capture.savedPending"))).toBeInTheDocument();
  });

  it("keeps the text and reports a rejected capture", async () => {
    renderPopup({ handlers: { ...signedIn, "capture.manual": () => ({ outcome: "failed" }) } });
    await typeWord("go");
    save();
    expect(await screen.findByText(t("errors.vocabInvalidCapture"))).toBeInTheDocument();
    expect(screen.getByLabelText(t("capture.wordOrPhrase"))).toHaveValue("go");
  });
});

describe("popup sync bar", () => {
  it("shows the queue and retries with outbox.flush", async () => {
    let status = { ...emptyOutbox, capture: { pending: 2, failed: 1 }, pending: 2, failed: 1 };
    const view = renderPopup({
      handlers: {
        ...signedIn,
        "outbox.status": () => status,
        "outbox.flush": () => {
          status = emptyOutbox;
          return status;
        },
      },
    });
    expect(await screen.findByText(t("sync.status", { pending: 2, failed: 1 }))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t("sync.now") }));
    expect(await screen.findByText(t("sync.complete"))).toBeInTheDocument();
    expect(await screen.findByText(t("sync.everything"))).toBeInTheDocument();
    expect(view.sentOf("outbox.flush")).toHaveLength(1);
  });

  it("says when sync is unavailable and hides the bar when signed out and idle", async () => {
    renderPopup({
      handlers: {
        ...signedIn,
        "outbox.status": () => {
          throw new Error("down");
        },
      },
    });
    expect(await screen.findByText(t("sync.unavailable"))).toBeInTheDocument();
  });

  it("hides the bar for a signed-out popup with nothing queued", async () => {
    renderPopup();
    await screen.findByRole("heading", { name: t("auth.saveWhileReading") });
    expect(screen.queryByText(t("sync.everything"))).not.toBeInTheDocument();
  });
});

describe("popup settings", () => {
  async function openSettings(options: Parameters<typeof renderPopup>[0] = {}) {
    const view = renderPopup({ handlers: signedIn, ...options });
    await screen.findByRole("heading", { name: t("capture.worthRemembering") });
    fireEvent.click(screen.getByRole("button", { name: t("popup.openBrowserSettings") }));
    await screen.findByRole("heading", { name: t("settings.capture.title") });
    return view;
  }
  const smartCapture = () => screen.getByLabelText(new RegExp(t("settings.selectionBubble")));

  it("requests HTTPS page access before enabling Smart Capture", async () => {
    const view = await openSettings();
    fireEvent.click(smartCapture());
    await waitFor(() => expect(smartCapture()).toBeChecked());
    expect(view.permissions.request).toHaveBeenCalledWith({ origins: ["https://*/*"] });
    fireEvent.click(screen.getByRole("button", { name: t("settings.saveSettings") }));
    expect(await screen.findByText(t("settings.saved"))).toBeInTheDocument();
    expect(view.store.getExtension().smartCaptureEnabled).toBe(true);
  });

  it("keeps Smart Capture off when the permission is refused", async () => {
    const view = await openSettings({ granted: false });
    fireEvent.click(smartCapture());
    expect(await screen.findByText(t("settings.permissionSelection"))).toBeInTheDocument();
    expect(smartCapture()).not.toBeChecked();
    expect(view.store.getExtension().smartCaptureEnabled).toBe(false);
  });

  it("rejects an API URL that is neither HTTPS nor localhost", async () => {
    const view = await openSettings();
    fireEvent.change(screen.getByLabelText(t("settings.apiUrl")), { target: { value: "http://example.com" } });
    fireEvent.click(screen.getByRole("button", { name: t("settings.saveSettings") }));
    expect(await screen.findByText(t("settings.apiUrlInvalid"))).toBeInTheDocument();
    expect(view.permissions.request).not.toHaveBeenCalled();
    expect(view.store.getExtension().apiBaseUrl).toBe("http://localhost:18081");
  });

  it("requests the origin of a valid HTTPS API URL, then saves", async () => {
    const view = await openSettings();
    fireEvent.change(screen.getByLabelText(t("settings.apiUrl")), { target: { value: "https://api.example.com/" } });
    fireEvent.click(screen.getByRole("button", { name: t("settings.saveSettings") }));
    expect(await screen.findByText(t("settings.saved"))).toBeInTheDocument();
    expect(view.permissions.request).toHaveBeenCalledWith({ origins: ["https://api.example.com/*"] });
    expect(view.store.getExtension().apiBaseUrl).toBe("https://api.example.com");
  });

  it("does not save when the API host permission is refused", async () => {
    const view = await openSettings({ granted: false });
    fireEvent.change(screen.getByLabelText(t("settings.apiUrl")), { target: { value: "https://api.example.com" } });
    fireEvent.click(screen.getByRole("button", { name: t("settings.saveSettings") }));
    expect(await screen.findByText(t("settings.permissionApi"))).toBeInTheDocument();
    expect(view.store.getExtension().apiBaseUrl).toBe("http://localhost:18081");
  });

  it("does not request a permission for a localhost API URL", async () => {
    const view = await openSettings();
    fireEvent.click(screen.getByRole("button", { name: t("settings.saveSettings") }));
    expect(await screen.findByText(t("settings.saved"))).toBeInTheDocument();
    expect(view.permissions.request).not.toHaveBeenCalled();
  });

  it("discards unsaved edits when the panel is closed with Done", async () => {
    await openSettings();
    fireEvent.click(screen.getByLabelText(new RegExp(t("settings.savePageUrl"))));
    expect(screen.getByLabelText(new RegExp(t("settings.savePageUrl")))).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: t("common.done") }));
    fireEvent.click(await screen.findByRole("button", { name: t("popup.openBrowserSettings") }));
    expect(await screen.findByLabelText(new RegExp(t("settings.savePageUrl")))).toBeChecked();
  });
});

describe("popup update notice", () => {
  it("shows the reload notice when the worker cannot be reached and reloads on request", async () => {
    // No handler for auth.status: the worker does not know the message.
    const view = renderPopup({ handlers: { "auth.status": undefined } });
    expect(await screen.findByRole("alert")).toHaveTextContent(t("errors.extensionUpdateRequired"));
    fireEvent.click(screen.getByRole("button", { name: t("common.reloadVade") }));
    expect(view.runtime.reload).toHaveBeenCalledTimes(1);
  });
});
