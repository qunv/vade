import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../core/api/errors";
import { createI18n } from "../../core/i18n/i18n";
import { fakeAuth, renderApp, type ApiHandler } from "../../test/fakePlatform";

const en = createI18n("en");
const t = (key: string) => en.t(key);

type Json = Record<string, unknown>;
interface Call {
  method: string;
  path: string;
  body: Json | null;
}

interface Script {
  hasPassword?: boolean;
  failLearningPatch?: boolean;
  passwordError?: string;
  passwordProof?: { code: string; verifier: string };
}

function setup(script: Script = {}) {
  const calls: Call[] = [];
  let learning: Json = {
    new_cards_per_day: 10,
    review_goal_per_day: 30,
    preferred_source_language: "en",
    preferred_target_language: "vi",
    desired_retention: 0.9,
  };
  let reminder: Json = {
    enabled: false,
    timezone: "Asia/Saigon",
    max_notifications_per_day: 12,
    min_interval_minutes: 30,
  };
  const handler: ApiHandler = (path, init) => {
    const method = init?.method ?? "GET";
    const body = init?.body ? (JSON.parse(String(init.body)) as Json) : null;
    calls.push({ method, path, body });
    if (path === "/v1/learning-preferences") {
      if (method === "PATCH") {
        if (script.failLearningPatch)
          return Promise.reject(new ApiError({ code: "VOCAB_INVALID_LEARNING_PREFERENCES", status: 400 }));
        learning = { ...learning, ...body };
      }
      return learning;
    }
    if (path === "/v1/reminder-preferences") {
      if (method === "PATCH") reminder = { ...reminder, ...body };
      return reminder;
    }
    if (path === "/v1/auth/password") {
      if (method === "GET") return { has_password: script.hasPassword ?? false };
      if (script.passwordError) return Promise.reject(new ApiError({ code: script.passwordError, status: 400 }));
      return { has_password: true };
    }
    if (path === "/v1/auth/web/password") return { has_password: true };
    if (path === "/v1/home") return {};
    throw new Error(`unexpected ${method} ${path}`);
  };
  return { calls, handler };
}

const open = (script?: Script) => {
  const { auth } = fakeAuth("signedIn");
  const s = setup(script);
  const view = renderApp(
    "/settings",
    {
      ...auth,
      passwordSetup: {
        start: async () => undefined,
        finish: () => undefined,
        takeProof: () => script?.passwordProof ?? null,
      },
    },
    ["en-US"],
    s.handler,
  );
  return { ...view, calls: s.calls };
};

const input = (label: string) => screen.findByLabelText(label);
const patches = (calls: Call[], path: string) => calls.filter((c) => c.method === "PATCH" && c.path === path);

describe("Settings", () => {
  it("shows the five sections and sub-navigation, without extension-only controls", async () => {
    open({ hasPassword: true });
    await input(t("settings.newWordsPerDay"));
    const nav = screen.getByRole("navigation", { name: t("settings.onThisPage") });
    for (const key of [
      "settings.account",
      "settings.appearance",
      "settings.study",
      "settings.reminders",
      "settings.advanced",
    ]) {
      expect(within(nav).getByRole("button", { name: t(key) })).toBeInTheDocument();
    }
    expect(screen.getByRole("heading", { name: t("settings.signInSecurity") })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: t("settings.themeLanguage") })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: t("settings.dailyStudy") })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: t("settings.reviewNotifications") })).toBeInTheDocument();
    expect(screen.getByText(t("settings.fsrs"))).toBeInTheDocument();
    expect(screen.queryByText(t("settings.apiUrl"))).not.toBeInTheDocument();
    expect(screen.queryByText(t("settings.selectionBubble"))).not.toBeInTheDocument();
    expect(screen.queryByText(t("settings.capturePrivacy"))).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t("settings.saveChanges") })).not.toBeInTheDocument();
  });

  it("saves learning preferences from the dirty save bar and restores on cancel", async () => {
    const { calls } = open();
    const field = await input(t("settings.newWordsPerDay"));
    fireEvent.change(field, { target: { value: "15" } });
    expect(screen.getByText(t("settings.unsaved"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t("settings.cancelChanges") }));
    expect(field).toHaveValue(10);
    expect(screen.queryByRole("button", { name: t("settings.saveChanges") })).not.toBeInTheDocument();

    fireEvent.change(field, { target: { value: "15" } });
    fireEvent.click(screen.getByRole("button", { name: t("settings.saveChanges") }));
    await waitFor(() => expect(patches(calls, "/v1/learning-preferences")).toHaveLength(1));
    expect(patches(calls, "/v1/learning-preferences")[0]?.body).toMatchObject({
      new_cards_per_day: 15,
      preferred_source_language: "en",
      preferred_target_language: "vi",
    });
    expect(patches(calls, "/v1/reminder-preferences")).toHaveLength(0);
    expect(await screen.findByText(t("settings.saved"))).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: t("settings.saveChanges") })).not.toBeInTheDocument(),
    );
    expect(field).toHaveValue(15);
  });

  it("saves reminder preferences and explains that the extension delivers them", async () => {
    const { calls } = open();
    await input(t("settings.newWordsPerDay"));
    expect(screen.getByText(t("web.settings.remindersViaExtension"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: new RegExp(t("settings.dueNotifications")) }));
    fireEvent.click(screen.getByRole("button", { name: t("settings.saveChanges") }));
    await waitFor(() => expect(patches(calls, "/v1/reminder-preferences")).toHaveLength(1));
    expect(patches(calls, "/v1/reminder-preferences")[0]?.body).toMatchObject({
      enabled: true,
      timezone: "Asia/Saigon",
    });
    expect(patches(calls, "/v1/learning-preferences")).toHaveLength(0);
  });

  it("lets an SSO-only account create a password after checking the confirmation", async () => {
    const passwordProof = { code: "one-time-code", verifier: "current-tab" };
    const { calls } = open({ hasPassword: false, passwordProof });
    expect(await screen.findByText(t("settings.ssoOnly"))).toBeInTheDocument();
    fireEvent.change(await input(t("settings.newPassword")), { target: { value: "secret1" } });
    fireEvent.change(screen.getByLabelText(t("settings.confirmPassword")), { target: { value: "secret2" } });
    fireEvent.click(screen.getByRole("button", { name: t("settings.createPassword") }));
    expect(await screen.findByText(t("settings.passwordMismatch"))).toBeInTheDocument();
    expect(calls.some((c) => c.method === "POST")).toBe(false);

    fireEvent.change(screen.getByLabelText(t("settings.confirmPassword")), { target: { value: "secret1" } });
    fireEvent.click(screen.getByRole("button", { name: t("settings.createPassword") }));
    await waitFor(() =>
      expect(calls.filter((c) => c.method === "POST" && c.path === "/v1/auth/web/password")).toHaveLength(1),
    );
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ password: "secret1", ...passwordProof });
    expect(await screen.findByText(t("settings.passwordEnabled"))).toBeInTheDocument();
    expect(screen.getByLabelText(t("settings.currentPassword"))).toHaveValue("");
  });

  it("asks for provider confirmation before exposing the new password form", async () => {
    open({ hasPassword: false });
    expect(await screen.findByText(t("settings.verifyPasswordSetup"))).toBeInTheDocument();
    expect(screen.queryByLabelText(t("settings.newPassword"))).toBeNull();
  });

  it("shows the localized error when the current password is wrong", async () => {
    const { calls } = open({ hasPassword: true, passwordError: "AUTH_CURRENT_PASSWORD_INVALID" });
    fireEvent.change(await input(t("settings.currentPassword")), { target: { value: "wrong1" } });
    fireEvent.change(screen.getByLabelText(t("settings.newPassword")), { target: { value: "secret1" } });
    fireEvent.change(screen.getByLabelText(t("settings.confirmPassword")), { target: { value: "secret1" } });
    fireEvent.click(screen.getByRole("button", { name: t("settings.changePassword") }));
    expect(await screen.findByText(t("errors.authCurrentPasswordInvalid"))).toBeInTheDocument();
    expect(calls.find((c) => c.method === "PATCH" && c.path === "/v1/auth/password")?.body).toEqual({
      current_password: "wrong1",
      new_password: "secret1",
    });
    expect(screen.getByLabelText(t("settings.currentPassword"))).toHaveValue("");
  });

  it("applies theme and language locally without calling the server", async () => {
    const { calls } = open();
    await input(t("settings.newWordsPerDay"));
    const before = calls.length;
    fireEvent.click(screen.getByRole("radio", { name: /Dark/ }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    fireEvent.change(screen.getByRole("combobox", { name: t("settings.appLanguage") }), { target: { value: "vi" } });
    expect(await screen.findByRole("heading", { name: "Cài đặt", level: 1 })).toBeInTheDocument();
    expect(calls).toHaveLength(before);
    expect(calls.some((c) => c.method !== "GET")).toBe(false);
  });

  it("keeps the save bar and reports an error when saving fails", async () => {
    const { calls } = open({ failLearningPatch: true });
    const field = await input(t("settings.reviewGoal"));
    fireEvent.change(field, { target: { value: "40" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: t("settings.saveChanges") })));
    await waitFor(() => expect(screen.getAllByText(t("settings.couldNotSave")).length).toBeGreaterThan(0));
    expect(screen.getAllByText(t("errors.vocabInvalidLearning")).length).toBeGreaterThan(0);
    expect(field).toHaveValue(40);
    expect(patches(calls, "/v1/learning-preferences")).toHaveLength(1);
    expect(screen.getByRole("button", { name: t("settings.saveChanges") })).toBeEnabled();
  });
});
