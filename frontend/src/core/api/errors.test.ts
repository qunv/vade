import { describe, expect, it } from "vitest";
import { ApiError, apiErrorFromResponse, errorMessageKey, messageKeyFor } from "./errors";
import { unwrapResponse } from "./http";

describe("API errors", () => {
  it("prefers the stable error code over the HTTP status", () => {
    const error = apiErrorFromResponse({ error_code: "AUTH_EMAIL_EXISTS", message: "Email already exists" }, 409);
    expect(error).toMatchObject({ code: "AUTH_EMAIL_EXISTS", messageKey: "errors.authEmailExists", status: 409 });
    expect(error.serverMessage).toBe("Email already exists");
    expect(error.retriable).toBe(false);
  });

  it("reads the code from meta and falls back by status", () => {
    expect(apiErrorFromResponse({ meta: { error_code: "RATE_LIMIT_EXCEEDED" } }, 429).messageKey).toBe(
      "errors.rateLimited",
    );
    expect(apiErrorFromResponse(null, 503)).toMatchObject({ code: "HTTP_503", messageKey: "errors.serverUnavailable" });
    expect(errorMessageKey("CLIENT_SSO_SOMETHING")).toBe("errors.ssoProviderFailed");
    expect(errorMessageKey("UNKNOWN", 400)).toBe("errors.generic");
  });

  it("never exposes raw exceptions as message keys", () => {
    expect(messageKeyFor(new Error("boom"))).toBe("errors.generic");
    expect(messageKeyFor(new ApiError({ code: "CLIENT_NETWORK_ERROR" }))).toBe("errors.network");
  });

  it("unwraps the response envelope", () => {
    expect(unwrapResponse({ meta: {}, data: { a: 1 } })).toEqual({ a: 1 });
    expect(unwrapResponse({ result: 2 })).toBe(2);
    expect(unwrapResponse("x")).toBe("x");
  });
});
