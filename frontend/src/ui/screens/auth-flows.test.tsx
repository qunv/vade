import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeAuth, rejectWith, renderApp } from "../../test/fakePlatform";

const submit = () => {
  const form = screen.getByLabelText("Email").closest("form");
  if (!form) throw new Error("form not found");
  fireEvent.submit(form);
};

describe("auth flows", () => {
  it("sends signed-out visitors to sign-in and returns them afterwards", async () => {
    const { auth } = fakeAuth("signedOut");
    const { router } = renderApp("/library?sort=alpha", auth);
    expect(await screen.findByRole("heading", { name: "Continue learning" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/signin");
    expect(router.state.location.search).toBe("?next=%2Flibrary%3Fsort%3Dalpha");

    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ann@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret-1" } });
    submit();
    await waitFor(() => expect(router.state.location.pathname).toBe("/library"));
    expect(auth.signIn).toHaveBeenCalledWith("ann@example.com", "secret-1");
    expect(await screen.findByRole("heading", { name: "Your vocabulary", level: 1 })).toBeInTheDocument();
  });

  it("shows a localized error and clears the password on failure", async () => {
    const { auth } = fakeAuth("signedOut");
    auth.signIn.mockImplementation(rejectWith("AUTH_INVALID_CREDENTIALS"));
    renderApp("/signin", auth);
    await screen.findByRole("heading", { name: "Continue learning" });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ann@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "wrong-pass" } });
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent(/email or password/i);
    expect(screen.getByLabelText("Password")).toHaveValue("");
  });

  it("creates an account and returns to sign-in with the email filled in", async () => {
    const { auth } = fakeAuth("signedOut");
    const { router } = renderApp("/signup", auth);
    await screen.findByRole("heading", { name: "Create account" });
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ann" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ann@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret-1" } });
    submit();
    await waitFor(() => expect(router.state.location.pathname).toBe("/signin"));
    expect(auth.signUp).toHaveBeenCalledWith("Ann", "ann@example.com", "secret-1");
    expect(screen.getByLabelText("Email")).toHaveValue("ann@example.com");
    expect(screen.getByRole("status")).toHaveTextContent(/account created/i);
  });

  it("offers a retry when the server is unreachable", async () => {
    const { auth } = fakeAuth("unavailable");
    renderApp("/home", auth);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(auth.restore).toHaveBeenCalled();
  });

  it("switches language and theme, then signs out", async () => {
    const { auth } = fakeAuth("signedIn");
    const { router } = renderApp("/settings", auth);
    await screen.findByRole("heading", { name: "Settings", level: 1 });

    fireEvent.click(screen.getByRole("radio", { name: /Dark/ }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(window.localStorage.getItem("vade.theme")).toBe("dark");

    fireEvent.change(screen.getByRole("combobox", { name: "App language" }), { target: { value: "vi" } });
    expect(await screen.findByRole("heading", { name: "Cài đặt", level: 1 })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("vi");

    await act(async () => fireEvent.click(screen.getByRole("button", { name: /đăng xuất/i })));
    await waitFor(() => expect(router.state.location.pathname).toBe("/signin"));
    expect(auth.signOut).toHaveBeenCalled();
  });
});

describe("handoff and SSO callback", () => {
  it("exchanges the handoff code, strips it from the URL and opens `next`", async () => {
    window.history.replaceState(null, "", "/auth/handoff#code=one-time&next=%2Flibrary");
    const { auth } = fakeAuth("signedOut");
    const { router } = renderApp("/auth/handoff", auth);
    expect(window.location.hash).toBe("");
    await waitFor(() => expect(router.state.location.pathname).toBe("/library"));
    expect(auth.exchangeHandoffCode).toHaveBeenCalledWith("one-time");
  });

  it("keeps an existing web session instead of exchanging", async () => {
    window.history.replaceState(null, "", "/auth/handoff#code=one-time&next=%2Fgrammar");
    const { auth } = fakeAuth("signedIn");
    const { router } = renderApp("/auth/handoff", auth);
    await waitFor(() => expect(router.state.location.pathname).toBe("/grammar"));
    expect(auth.exchangeHandoffCode).not.toHaveBeenCalled();
  });

  it("ignores unsafe `next` targets", async () => {
    window.history.replaceState(null, "", "/auth/handoff#code=c&next=https%3A%2F%2Fevil.example");
    const { auth } = fakeAuth("signedOut");
    const { router } = renderApp("/auth/handoff", auth);
    await waitFor(() => expect(router.state.location.pathname).toBe("/home"));
  });

  it("explains an expired handoff and offers sign-in", async () => {
    window.history.replaceState(null, "", "/auth/handoff#code=stale");
    const { auth } = fakeAuth("signedOut");
    auth.exchangeHandoffCode.mockImplementation(rejectWith("AUTH_HANDOFF_EXPIRED"));
    renderApp("/auth/handoff", auth);
    expect(await screen.findByRole("alert")).toHaveTextContent(/link has expired/i);
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
  });

  it("completes SSO and returns to the page that started it", async () => {
    window.sessionStorage.setItem("vade.sso.next", "/reading");
    window.history.replaceState(null, "", "/auth/sso/callback#code=sso-code");
    const { auth } = fakeAuth("signedOut");
    const { router } = renderApp("/auth/sso/callback", auth);
    await waitFor(() => expect(router.state.location.pathname).toBe("/reading"));
    expect(auth.exchangeSSOCode).toHaveBeenCalledWith("sso-code");
    expect(window.sessionStorage.getItem("vade.sso.next")).toBeNull();
  });

  it("reports a cancelled SSO attempt", async () => {
    window.history.replaceState(null, "", "/auth/sso/callback#error=authorization_cancelled");
    const { auth } = fakeAuth("signedOut");
    renderApp("/auth/sso/callback", auth);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(auth.exchangeSSOCode).not.toHaveBeenCalled();
  });
});
