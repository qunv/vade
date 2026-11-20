import { describe, expect, it } from "vitest";
import { ApiError } from "../api/errors";
import { deserializeError, isExtensionEnvelope, safeWebPath, serializeError } from "./messages";

describe("extension messages", () => {
  it("accepts only known message envelopes", () => {
    expect(isExtensionEnvelope({ type: "auth.status", payload: {} })).toBe(true);
    expect(isExtensionEnvelope({ type: "review.answer", payload: {} })).toBe(false);
    expect(isExtensionEnvelope({ type: "auth.status" })).toBe(false);
    expect(isExtensionEnvelope({ type: "auth.status", payload: null })).toBe(false);
    expect(isExtensionEnvelope(null)).toBe(false);
  });

  it("round-trips API errors so localized copy still applies", () => {
    const original = new ApiError({ status: 401, code: "AUTH_INVALID_CREDENTIALS", serverMessage: "bad" });
    const restored = deserializeError(serializeError(original));
    expect(restored).toBeInstanceOf(ApiError);
    expect(restored).toMatchObject({ status: 401, code: "AUTH_INVALID_CREDENTIALS", serverMessage: "bad" });
    expect(restored.messageKey).toBe(original.messageKey);
    expect(serializeError(new Error("boom"))).toEqual({
      status: 0,
      code: "CLIENT_EXTENSION_ERROR",
      serverMessage: "boom",
    });
  });

  it("allows only same-origin web paths", () => {
    expect(safeWebPath("/review?source=notification")).toBe("/review?source=notification");
    expect(safeWebPath("https://evil.example/")).toBe("/home");
    expect(safeWebPath("//evil.example/")).toBe("/home");
    expect(safeWebPath("/\\evil.example")).toBe("/home");
    expect(safeWebPath(undefined)).toBe("/home");
  });
});
