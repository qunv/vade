import { describe, expect, it, vi } from "vitest";
import { ApiError, messageKeyFor } from "../../core/api/errors";
import { serializeError } from "../../core/extension/messages";
import { isExtensionUpdateRequired } from "../../core/extension/update-required";
import { sendExtensionMessage } from "./messaging";

const runtimeReplying = (reply: unknown) => ({ sendMessage: vi.fn(() => Promise.resolve(reply)) });
const runtimeFailing = (message: string) => ({ sendMessage: vi.fn(() => Promise.reject(new Error(message))) });

describe("sendExtensionMessage", () => {
  it("sends an envelope and unwraps the reply data", async () => {
    const runtime = runtimeReplying({ ok: true, data: { authenticated: false, user: null } });
    await expect(sendExtensionMessage("auth.status", {}, { runtime })).resolves.toEqual({
      authenticated: false,
      user: null,
    });
    expect(runtime.sendMessage).toHaveBeenCalledWith({ type: "auth.status", payload: {} });
  });

  it("restores a serialized ApiError so the UI can localize it", async () => {
    const original = new ApiError({ status: 401, code: "AUTH_INVALID_CREDENTIALS", serverMessage: "nope" });
    const runtime = runtimeReplying({ ok: false, error: serializeError(original) });
    const error = await sendExtensionMessage("auth.signin", { email: "a@b.c", password: "x" }, { runtime }).catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 401, code: "AUTH_INVALID_CREDENTIALS", serverMessage: "nope" });
    expect(messageKeyFor(error)).toBe("errors.authInvalidCredentials");
  });

  it.each(["Extension context invalidated.", "Could not establish connection. Receiving end does not exist."])(
    "reports an update-required error for %s",
    async (message) => {
      const onUpdateRequired = vi.fn();
      const error = await sendExtensionMessage(
        "auth.status",
        {},
        {
          runtime: runtimeFailing(message),
          onUpdateRequired,
        },
      ).catch((caught: unknown) => caught);
      expect(isExtensionUpdateRequired(error)).toBe(true);
      expect(onUpdateRequired).toHaveBeenCalledTimes(1);
    },
  );

  it("treats a worker that rejects the message type as outdated", async () => {
    const runtime = runtimeReplying({
      ok: false,
      error: { status: 0, code: "CLIENT_EXTENSION_ERROR", serverMessage: "Unsupported extension message" },
    });
    const error = await sendExtensionMessage("web.open", { next: "/home" }, { runtime }).catch((c: unknown) => c);
    expect(isExtensionUpdateRequired(error)).toBe(true);
  });

  it("wraps other transport failures and empty replies without flagging an update", async () => {
    const onUpdateRequired = vi.fn();
    const failed = await sendExtensionMessage(
      "auth.status",
      {},
      {
        runtime: runtimeFailing("boom"),
        onUpdateRequired,
      },
    ).catch((caught: unknown) => caught);
    const empty = await sendExtensionMessage(
      "auth.status",
      {},
      {
        runtime: runtimeReplying(undefined),
        onUpdateRequired,
      },
    ).catch((caught: unknown) => caught);
    for (const error of [failed, empty]) {
      expect(error).toBeInstanceOf(ApiError);
      expect(isExtensionUpdateRequired(error)).toBe(false);
    }
    expect(onUpdateRequired).not.toHaveBeenCalled();
  });
});
