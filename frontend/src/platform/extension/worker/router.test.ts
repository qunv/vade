import { describe, expect, it, vi } from "vitest";
import type { ApiClient } from "../../../core/api/client";
import { ApiError } from "../../../core/api/errors";
import { createMessageRouter, type MessageHandlers } from "./router";
import { EXTENSION_ID, EXTENSION_URL } from "./testing";

const page = { id: EXTENSION_ID, url: `${EXTENSION_URL}popup.html` } as chrome.runtime.MessageSender;
const contentScript = {
  id: EXTENSION_ID,
  url: "https://evil.example/",
  tab: { id: 1 },
} as chrome.runtime.MessageSender;

function setup() {
  const request = vi.fn(async () => ({ hello: "world" }));
  const api = { request } as unknown as ApiClient;
  const status = vi.fn(async () => ({ authenticated: false, user: null }));
  const handlers = { "auth.status": status } as unknown as MessageHandlers;
  const route = createMessageRouter({ handlers, api, extensionId: EXTENSION_ID, extensionUrl: EXTENSION_URL });
  return { route, request, status };
}

const apiRequest = (payload: Record<string, unknown>) => ({ type: "api.request", payload });

describe("message router", () => {
  it("replies with an ok envelope for a known type", async () => {
    const { route, status } = setup();
    expect(await route({ type: "auth.status", payload: {} }, page)).toEqual({
      ok: true,
      data: { authenticated: false, user: null },
    });
    expect(status).toHaveBeenCalledWith({});
  });

  it("rejects non-envelopes and unknown types", async () => {
    const { route, status } = setup();
    for (const message of [null, "auth.status", {}, { type: "auth.status" }, { type: "auth.status", payload: null }]) {
      expect(await route(message, page)).toMatchObject({ ok: false, error: { code: "CLIENT_INVALID_MESSAGE" } });
    }
    expect(await route({ type: "smart.lookup", payload: {} }, page)).toMatchObject({ ok: false });
    expect(await route({ type: "review.current", payload: {} }, page)).toMatchObject({ ok: false });
    expect(status).not.toHaveBeenCalled();
  });

  it("serializes handler errors as data", async () => {
    const { route, status } = setup();
    status.mockRejectedValueOnce(new ApiError({ status: 503, code: "X", serverMessage: "down" }));
    expect(await route({ type: "auth.status", payload: {} }, page)).toEqual({
      ok: false,
      error: { status: 503, code: "X", serverMessage: "down" },
    });
  });

  it("proxies api.request for the extension's own pages", async () => {
    const { route, request } = setup();
    const reply = await route(apiRequest({ path: "/v1/home?x=1", method: "post", body: { a: 1 } }), page);
    expect(reply).toEqual({ ok: true, data: { hello: "world" } });
    expect(request).toHaveBeenCalledWith("/v1/home?x=1", { method: "POST", body: '{"a":1}' });
  });

  it("rejects api.request from a content script, a foreign sender and other extension URLs", async () => {
    const { route, request } = setup();
    const message = apiRequest({ path: "/v1/home", method: "GET" });
    const senders = [
      contentScript,
      { id: "other-extension", url: `${EXTENSION_URL}popup.html` },
      { id: EXTENSION_ID, url: "https://evil.example/" },
      { id: EXTENSION_ID },
    ] as chrome.runtime.MessageSender[];
    for (const sender of senders) {
      expect(await route(message, sender)).toMatchObject({ ok: false, error: { code: "CLIENT_FORBIDDEN_SENDER" } });
    }
    expect(request).not.toHaveBeenCalled();
  });

  it("accepts an extension page opened in a tab", async () => {
    const { route, request } = setup();
    const inTab = {
      id: EXTENSION_ID,
      url: `${EXTENSION_URL}popup.html`,
      tab: { id: 2 },
    } as chrome.runtime.MessageSender;
    expect(await route(apiRequest({ path: "/v1/home", method: "GET" }), inTab)).toMatchObject({ ok: true });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("limits content scripts to the four smart.* messages", async () => {
    const lookup = vi.fn(async () => ({ authenticated: true }));
    const status = vi.fn(async () => ({ authenticated: false, user: null }));
    const request = vi.fn(async () => ({}));
    const handlers = {
      "auth.status": status,
      "smart.lookup": lookup,
      "smart.preview": lookup,
      "smart.capture": lookup,
      "smart.open": lookup,
    } as unknown as MessageHandlers;
    const route = createMessageRouter({
      handlers,
      api: { request } as unknown as ApiClient,
      extensionId: EXTENSION_ID,
      extensionUrl: EXTENSION_URL,
    });
    for (const type of ["smart.lookup", "smart.preview", "smart.capture", "smart.open"]) {
      expect(await route({ type, payload: {} }, contentScript)).toMatchObject({ ok: true });
    }
    expect(lookup).toHaveBeenCalledTimes(4);
    for (const type of ["auth.status", "auth.signin", "outbox.flush", "web.open", "capture.manual", "api.request"]) {
      expect(await route({ type, payload: {} }, contentScript)).toMatchObject({
        ok: false,
        error: { code: "CLIENT_FORBIDDEN_SENDER" },
      });
    }
    expect(status).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });

  it("rejects api.request paths outside /v1/ and unsupported methods", async () => {
    const { route, request } = setup();
    const paths = [
      "/health",
      "v1/home",
      "/v1",
      "//evil.example/v1/x",
      "/v1/../admin",
      "/v1/a/./b",
      "/v1\\x",
      "https://evil.example/v1/x",
    ];
    for (const path of paths) {
      expect(await route(apiRequest({ path, method: "GET" }), page)).toMatchObject({
        ok: false,
        error: { code: "CLIENT_INVALID_API_REQUEST" },
      });
    }
    for (const method of ["TRACE", "CONNECT", "", 5]) {
      expect(await route(apiRequest({ path: "/v1/home", method }), page)).toMatchObject({ ok: false });
    }
    expect(request).not.toHaveBeenCalled();
  });
});
