import { STORAGE } from "./constants.js";
import { loadSettings } from "./settings.js";

let refreshPromise = null;

export class ApiError extends Error {
  constructor(message, { status = 0, retriable = true } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.retriable = retriable;
  }
}

export async function signIn(email, password, { fetchImpl = fetch } = {}) {
  const settings = await loadSettings();
  const installationKey = await ensureInstallationKey();
  const payload = await requestJSON(`${settings.apiBaseUrl}/v1/auth/signin`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, idfa: installationKey, client_type: "CHROME_EXTENSION" })
  }, fetchImpl);
  return persistAuthPayload(unwrapResponse(payload));
}

export async function getSSOProviders({ fetchImpl = fetch } = {}) {
  const settings = await loadSettings();
  const payload = await requestJSON(`${settings.apiBaseUrl}/v1/auth/sso/providers`, { method: "GET" }, fetchImpl);
  const data = unwrapResponse(payload) || {};
  return { google: data.google === true, apple: data.apple === true };
}

export async function signInWithSSO(provider, { fetchImpl = fetch, identity = chrome.identity } = {}) {
  provider = String(provider || "").trim().toLowerCase();
  if (!["google", "apple"].includes(provider)) {
    throw new ApiError("Unsupported SSO provider", { retriable: false });
  }
  if (!identity?.getRedirectURL || !identity?.launchWebAuthFlow) {
    throw new ApiError("Browser SSO is unavailable", { retriable: false });
  }
  const settings = await loadSettings();
  const redirectURI = identity.getRedirectURL("vade-sso");
  const startPayload = await requestJSON(`${settings.apiBaseUrl}/v1/auth/sso/start/${provider}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ redirect_uri: redirectURI })
  }, fetchImpl);
  const start = unwrapResponse(startPayload);
  if (!start?.authorization_url) {
    throw new ApiError("SSO response did not contain an authorization URL", { retriable: false });
  }
  let finalURL;
  try {
    finalURL = await identity.launchWebAuthFlow({ url: start.authorization_url, interactive: true });
  } catch (error) {
    throw new ApiError(error?.message || "SSO was cancelled", { retriable: false });
  }
  const code = parseSSORedirect(finalURL, redirectURI);
  const installationKey = await ensureInstallationKey();
  const exchangePayload = await requestJSON(`${settings.apiBaseUrl}/v1/auth/sso/exchange`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, idfa: installationKey, client_type: "CHROME_EXTENSION" })
  }, fetchImpl);
  return persistAuthPayload(unwrapResponse(exchangePayload));
}

export function parseSSORedirect(finalURL, expectedRedirectURI) {
  let actual, expected;
  try {
    actual = new URL(finalURL);
    expected = new URL(expectedRedirectURI);
  } catch {
    throw new ApiError("Invalid SSO redirect", { retriable: false });
  }
  if (actual.origin !== expected.origin || actual.pathname !== expected.pathname) {
    throw new ApiError("Unexpected SSO redirect", { retriable: false });
  }
  const providerError = actual.searchParams.get("error");
  if (providerError) {
    const friendly = providerError === "authorization_cancelled" ? "SSO was cancelled" : "Could not sign in with this provider";
    throw new ApiError(friendly, { retriable: false });
  }
  const code = actual.searchParams.get("code");
  if (!code || code.length > 1024) {
    throw new ApiError("SSO redirect did not contain a valid code", { retriable: false });
  }
  return code;
}

async function persistAuthPayload(data) {
  if (!data?.access_token || !data?.refresh_token) {
    throw new ApiError("Sign-in response did not contain tokens", { retriable: false });
  }
  await chrome.storage.session.set({
    [STORAGE.AUTH_ACCESS]: data.access_token,
    [STORAGE.AUTH_REFRESH]: data.refresh_token,
    [STORAGE.USER]: data.user || null
  });
  return data.user || null;
}

export async function signOut({ fetchImpl = fetch } = {}) {
  const settings = await loadSettings();
  const session = await chrome.storage.session.get(STORAGE.AUTH_REFRESH);
  const refreshToken = session[STORAGE.AUTH_REFRESH];
  if (refreshToken) {
    try {
      await requestJSON(`${settings.apiBaseUrl}/v1/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${refreshToken}` }
      }, fetchImpl);
    } catch {
      // Local sign-out must always succeed; server-side expiry/revocation is best effort when offline.
    }
  }
  await chrome.storage.session.remove([STORAGE.AUTH_ACCESS, STORAGE.AUTH_REFRESH, STORAGE.USER]);
}

export async function authStatus() {
  const state = await chrome.storage.session.get([STORAGE.AUTH_ACCESS, STORAGE.USER]);
  return { authenticated: Boolean(state[STORAGE.AUTH_ACCESS]), user: state[STORAGE.USER] || null };
}

export async function apiFetch(path, options = {}, { fetchImpl = fetch, retryAuth = true } = {}) {
  const settings = await loadSettings();
  const session = await chrome.storage.session.get(STORAGE.AUTH_ACCESS);
  const accessToken = session[STORAGE.AUTH_ACCESS];
  if (!accessToken) {
    throw new ApiError("Sign in to sync vocabulary", { status: 401, retriable: true });
  }
  const headers = new Headers(options.headers || {});
  headers.set("Authorization", `Bearer ${accessToken}`);
  if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");

  try {
    const response = await fetchImpl(`${settings.apiBaseUrl}${path}`, { ...options, headers });
    if (response.status === 401 && retryAuth && await refreshAccessToken(fetchImpl)) {
      return apiFetch(path, options, { fetchImpl, retryAuth: false });
    }
    if (!response.ok) {
      const body = await safeJSON(response);
      const message = extractErrorMessage(body) || `API request failed (${response.status})`;
      throw new ApiError(message, { status: response.status, retriable: isRetriableStatus(response.status) });
    }
    if (response.status === 204) return null;
    return unwrapResponse(await safeJSON(response));
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError("Network error while contacting vade", { retriable: true });
  }
}

export async function registerClient() {
  const installationKey = await ensureInstallationKey();
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const result = await apiFetch("/v1/clients/register", {
    method: "POST",
    body: JSON.stringify({
      installation_key: installationKey,
      client_type: "CHROME_EXTENSION",
      timezone,
      notifications_enabled: true,
      metadata: { extension_version: chrome.runtime.getManifest().version }
    })
  });
  if (result?.id) await chrome.storage.local.set({ [STORAGE.INSTALLATION_ID]: result.id });
  return result;
}

export async function sendCapture(payload) {
  return apiFetch("/v1/vocabulary/captures", { method: "POST", body: JSON.stringify(payload) });
}

export async function previewVocabularySenses(payload) {
  return apiFetch("/v1/vocabulary/senses/preview", { method: "POST", body: JSON.stringify(payload || {}) });
}

export async function getVocabulary(limit = 100) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 100));
  const result = await apiFetch(`/v1/vocabulary?limit=${encodeURIComponent(safeLimit)}`);
  return {
    items: Array.isArray(result?.items) ? result.items : [],
    nextCursor: result?.next_cursor || ""
  };
}

export async function searchLibrary({ query = "", status = "ACTIVE", learningState = "", favorite = false, tag = "", sort = "recent", limit = 50, offset = 0, cursor = "" } = {}) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (status) params.set("status", status);
  if (learningState) params.set("learning_state", learningState);
  if (favorite) params.set("favorite", "true");
  if (tag) params.set("tag", tag);
  if (sort) params.set("sort", sort);
  params.set("limit", String(limit));
  if (cursor) params.set("cursor", cursor);
  else params.set("offset", String(offset));
  const result = await apiFetch(`/v1/library?${params.toString()}`);
  return {
    items: Array.isArray(result?.items) ? result.items : [],
    total: Number(result?.total || 0), limit: Number(result?.limit || limit), offset: Number(result?.offset || offset),
    nextCursor: result?.next_cursor || ""
  };
}

export async function updateVocabulary(id, patch) {
  return apiFetch(`/v1/vocabulary/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch || {}) });
}

export async function getVocabularyDetail(id) {
  return apiFetch(`/v1/vocabulary/${encodeURIComponent(id)}`);
}

export async function retryVocabularyEnrichment(id) {
  return apiFetch(`/v1/vocabulary/${encodeURIComponent(id)}/enrich`, { method: "POST" });
}

export async function selectVocabularyMeanings(id, meanings) {
  return apiFetch(`/v1/vocabulary/${encodeURIComponent(id)}/meanings`, {
    method: "PATCH",
    body: JSON.stringify({ meanings })
  });
}

export async function getProgressOverview() {
  return apiFetch("/v1/progress/overview");
}

export async function getReminderPreferences() {
  return apiFetch("/v1/reminder-preferences");
}

export async function updateReminderPreferences(patch) {
  return apiFetch("/v1/reminder-preferences", { method: "PATCH", body: JSON.stringify(patch || {}) });
}

export async function getHome() {
  return apiFetch("/v1/home");
}

export async function getStudyQueue(limit = 20) {
  const result = await apiFetch(`/v1/study/queue?limit=${encodeURIComponent(limit)}`);
  return {
    items: Array.isArray(result?.items) ? result.items : [],
    dueCount: Number(result?.due_count || 0),
    newAvailable: Number(result?.new_available || 0),
    generatedAt: result?.generated_at || null
  };
}

export async function getLearningPreferences() {
  return apiFetch("/v1/learning-preferences");
}

export async function updateLearningPreferences(patch) {
  return apiFetch("/v1/learning-preferences", { method: "PATCH", body: JSON.stringify(patch || {}) });
}

export async function getDueReviews(limit = 1) {
  const result = await apiFetch(`/v1/reviews/due?limit=${encodeURIComponent(limit)}`);
  return Array.isArray(result?.items) ? result.items : [];
}

export async function getNextDue() {
  return apiFetch("/v1/reviews/next-due");
}

export async function getReviewPreviews(cardId) {
  const result = await apiFetch(`/v1/reviews/${encodeURIComponent(cardId)}/previews`);
  return Array.isArray(result?.items) ? result.items : [];
}

export async function sendReview(cardId, payload) {
  return apiFetch(`/v1/reviews/${encodeURIComponent(cardId)}/answer`, {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

export async function ensureInstallationKey() {
  const state = await chrome.storage.local.get(STORAGE.INSTALLATION_KEY);
  if (state[STORAGE.INSTALLATION_KEY]) return state[STORAGE.INSTALLATION_KEY];
  const key = crypto.randomUUID();
  await chrome.storage.local.set({ [STORAGE.INSTALLATION_KEY]: key });
  return key;
}

async function refreshAccessToken(fetchImpl) {
  if (refreshPromise) return refreshPromise;
  refreshPromise = performRefresh(fetchImpl).finally(() => { refreshPromise = null; });
  return refreshPromise;
}

async function performRefresh(fetchImpl) {
  const settings = await loadSettings();
  const session = await chrome.storage.session.get(STORAGE.AUTH_REFRESH);
  const refreshToken = session[STORAGE.AUTH_REFRESH];
  if (!refreshToken) return false;
  try {
    const payload = await requestJSON(`${settings.apiBaseUrl}/v1/auth/refresh`, {
      method: "POST",
      headers: { Authorization: `Bearer ${refreshToken}` }
    }, fetchImpl);
    const data = unwrapResponse(payload);
    if (!data?.access_token) return false;
    const values = { [STORAGE.AUTH_ACCESS]: data.access_token };
    if (data.refresh_token) values[STORAGE.AUTH_REFRESH] = data.refresh_token;
    await chrome.storage.session.set(values);
    return true;
  } catch {
    await signOut({ fetchImpl });
    return false;
  }
}

async function requestJSON(url, options, fetchImpl) {
  let response;
  try {
    response = await fetchImpl(url, options);
  } catch {
    throw new ApiError("Network error while contacting vade", { retriable: true });
  }
  const body = await safeJSON(response);
  if (!response.ok) {
    throw new ApiError(extractErrorMessage(body) || `API request failed (${response.status})`, {
      status: response.status,
      retriable: isRetriableStatus(response.status)
    });
  }
  return body;
}

async function safeJSON(response) {
  const text = await response.text();
  if (!text) return null;
  try { return JSON.parse(text); } catch { return null; }
}

export function unwrapResponse(payload) {
  if (!payload || typeof payload !== "object") return payload;
  if (Object.prototype.hasOwnProperty.call(payload, "data")) return payload.data;
  if (Object.prototype.hasOwnProperty.call(payload, "result")) return payload.result;
  return payload;
}

function isRetriableStatus(status) {
  return status === 401 || status === 408 || status === 429 || status >= 500;
}

function extractErrorMessage(payload) {
  if (!payload || typeof payload !== "object") return "";
  return payload.message || payload.error || payload.code || payload.data?.message || "";
}
