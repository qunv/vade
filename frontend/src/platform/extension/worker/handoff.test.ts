import { describe, expect, it } from "vitest";
import { createApiClient } from "../../../core/api/client";
import type { AuthSession } from "../../../core/auth/types";
import { createWebOpener } from "./handoff";
import { API, fakeChrome, fakeFetch, json, ok } from "./testing";

const auth = { getAccessToken: () => "token", refresh: async () => false } as unknown as AuthSession;

function setup(handler: Parameters<typeof fakeFetch>[0], authenticated = true) {
  const fake = fakeChrome();
  const { fetchImpl, calls } = fakeFetch(handler);
  const open = createWebOpener({
    api: createApiClient({ baseUrl: API, auth, fetchImpl }),
    auth: { status: async () => ({ authenticated, user: null }) },
    getBaseUrl: async () => API,
    tabs: fake.api.tabs,
  });
  return { open, calls, tabs: fake.api.tabs };
}

describe("web.open", () => {
  it("opens the handoff URL with the code and the encoded next path in the fragment", async () => {
    const { open, calls, tabs } = setup(() =>
      ok({ code: "a b/c+d", handoff_url: "https://app.example.com/auth/handoff" }),
    );
    const result = await open("/review?source=notification&x=1");
    const url =
      "https://app.example.com/auth/handoff#code=a%20b%2Fc%2Bd&next=%2Freview%3Fsource%3Dnotification%26x%3D1";
    expect(result).toEqual({ url, handoff: true });
    expect(tabs.create).toHaveBeenCalledWith({ url });
    expect(calls[0]).toMatchObject({ path: "/v1/auth/web/handoff" });
    expect(calls[0]?.init.method).toBe("POST");
    expect(calls[0]?.headers.get("Authorization")).toBe("Bearer token");
  });

  it("drops an existing fragment on the handoff URL", async () => {
    const { open } = setup(() => ok({ code: "c", handoff_url: "https://app.example.com/h#old" }));
    expect((await open("/home")).url).toBe("https://app.example.com/h#code=c&next=%2Fhome");
  });

  it("falls back to the plain web URL when signed out, without calling the API", async () => {
    const { open, calls, tabs } = setup(() => ok({}), false);
    expect(await open("/library/42")).toEqual({ url: `${API}/library/42`, handoff: false });
    expect(calls).toHaveLength(0);
    expect(tabs.create).toHaveBeenCalledWith({ url: `${API}/library/42` });
  });

  it("falls back when the handoff request fails or returns something unusable", async () => {
    for (const handler of [
      () => json(500, {}),
      () => ok({ code: "c" }),
      () => ok({ code: "c", handoff_url: "javascript:alert(1)" }),
      () => ok({ code: "c", handoff_url: "not a url" }),
    ]) {
      const { open } = setup(handler);
      expect(await open("/home")).toEqual({ url: `${API}/home`, handoff: false });
    }
  });

  it("never opens an absolute or protocol-relative next", async () => {
    const { open } = setup(() => ok({ code: "c", handoff_url: "https://app.example.com/h" }));
    for (const next of ["https://evil.example/", "//evil.example/x", "\\evil", "relative", 7, undefined]) {
      expect((await open(next)).url).toBe("https://app.example.com/h#code=c&next=%2Fhome");
    }
  });
});
