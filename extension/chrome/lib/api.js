import { STORAGE } from "./constants.js";
import { loadSettings } from "./settings.js";
import { getI18n } from "./i18n.js";

const t = (key) => getI18n().t(key);
const API_ERROR_KEYS = Object.freeze({
  CLIENT_NETWORK_ERROR: "errors.network",
  CLIENT_AUTH_REQUIRED: "errors.signInRequired",
  CLIENT_AUTH_INVALID_RESPONSE: "errors.authMissingTokens",
  CLIENT_SSO_UNSUPPORTED_PROVIDER: "errors.ssoUnsupportedProvider",
  CLIENT_SSO_BROWSER_UNAVAILABLE: "errors.ssoBrowserUnavailable",
  CLIENT_SSO_INVALID_RESPONSE: "errors.ssoMissingAuthorizationUrl",
  CLIENT_SSO_CANCELLED: "errors.ssoCancelled",
  CLIENT_SSO_AUTHORIZATION_CANCELLED: "errors.ssoCancelled",
  CLIENT_SSO_INVALID_REDIRECT: "errors.ssoInvalidRedirect",
  CLIENT_SSO_UNEXPECTED_REDIRECT: "errors.ssoUnexpectedRedirect",
  CLIENT_SSO_INVALID_CODE: "errors.ssoInvalidCode",
  CLIENT_PASSWORD_TOO_LONG: "auth.passwordTooLong",
  AUTH_INVALID_SIGNUP: "errors.authInvalidSignup",
  AUTH_EMAIL_EXISTS: "errors.authEmailExists",
  AUTH_INVALID_SIGNIN: "errors.authInvalidSignin",
  AUTH_INVALID_CREDENTIALS: "errors.authInvalidCredentials",
  AUTH_INVALID_PASSWORD_SETUP: "errors.authInvalidPasswordSetup",
  AUTH_PASSWORD_ALREADY_SET: "errors.authPasswordAlreadySet",
  AUTH_PASSWORD_SETUP_FAILED: "errors.authPasswordSetupFailed",
  AUTH_PASSWORD_STATUS_FAILED: "errors.authPasswordStatusFailed",
  AUTH_INVALID_PASSWORD_CHANGE: "errors.authInvalidPasswordChange",
  AUTH_CURRENT_PASSWORD_INVALID: "errors.authCurrentPasswordInvalid",
  AUTH_PASSWORD_NOT_SET: "errors.authPasswordNotSet",
  AUTH_PASSWORD_CHANGE_FAILED: "errors.authPasswordChangeFailed",
  AUTH_INVALID_REFRESH: "errors.authUnauthorized",
  AUTH_UNAUTHORIZED: "errors.authUnauthorized",
  RATE_LIMIT_EXCEEDED: "errors.rateLimited",
  SSO_PROVIDER_UNAVAILABLE: "errors.ssoProviderUnavailable",
  SSO_INVALID_REDIRECT: "errors.ssoInvalid",
  SSO_START_FAILED: "errors.ssoInvalid",
  SSO_ATTEMPT_INVALID: "errors.ssoInvalid",
  SSO_EXCHANGE_INVALID: "errors.ssoInvalid",
  SSO_EXCHANGE_EXPIRED: "errors.ssoInvalid",
  VOCAB_INVALID_CAPTURE: "errors.vocabInvalidCapture",
  VOCAB_UNSUPPORTED_LANGUAGE: "errors.vocabUnsupportedLanguage",
  VOCAB_INVALID_REVIEW: "errors.vocabInvalidReview",
  VOCAB_REVIEW_NOT_FOUND: "errors.vocabReviewNotFound",
  VOCAB_NOT_FOUND: "errors.vocabNotFound",
  VOCAB_SCHEDULE_CONFLICT: "errors.vocabScheduleConflict",
  VOCAB_INVALID_LIBRARY_REQUEST: "errors.vocabInvalidLibrary",
  VOCAB_LIBRARY_CONFLICT: "errors.vocabLibraryConflict",
  VOCAB_INVALID_TOPIC_REQUEST: "errors.vocabInvalidTopic",
  VOCAB_TOPIC_NOT_FOUND: "errors.vocabTopicNotFound",
  VOCAB_INVALID_LEARNING_PREFERENCES: "errors.vocabInvalidLearning",
  VOCAB_INVALID_PRACTICE_EVENT: "errors.vocabInvalidPractice",
  VOCAB_INVALID_REMINDER_PREFERENCES: "errors.vocabInvalidReminder",
  VOCAB_INVALID_LEXICAL_REQUEST: "errors.vocabInvalidLexical",
  VOCAB_SENSE_PREVIEW_UNAVAILABLE: "errors.vocabSensePreviewUnavailable",
  READING_INVALID_REQUEST: "errors.readingInvalidRequest",
  READING_UNAVAILABLE: "errors.readingUnavailable"
});

let refreshPromise = null;

export class ApiError extends Error {
  constructor(message, { status = 0, retriable = true, code = "", serverMessage = "" } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.retriable = retriable;
    this.code = code;
    this.serverMessage = serverMessage;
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

export async function signUp(displayName, email, password, { fetchImpl = fetch } = {}) {
  if (typeof displayName !== "string" || typeof email !== "string" || typeof password !== "string") {
    throw new ApiError(t("errors.authInvalidSignup"), { retriable: false, code: "AUTH_INVALID_SIGNUP" });
  }
  if (new TextEncoder().encode(password).length > 72) {
    throw new ApiError(t("auth.passwordTooLong"), { retriable: false, code: "CLIENT_PASSWORD_TOO_LONG" });
  }
  const settings = await loadSettings();
  const payload = await requestJSON(`${settings.apiBaseUrl}/v1/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ display_name: displayName.trim(), email: email.trim(), password })
  }, fetchImpl);
  // Signup creates an account, not a session. The learner signs in explicitly.
  return unwrapResponse(payload);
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
    throw new ApiError(t("errors.ssoUnsupportedProvider"), { retriable: false, code: "CLIENT_SSO_UNSUPPORTED_PROVIDER" });
  }
  if (!identity?.getRedirectURL || !identity?.launchWebAuthFlow) {
    throw new ApiError(t("errors.ssoBrowserUnavailable"), { retriable: false, code: "CLIENT_SSO_BROWSER_UNAVAILABLE" });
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
    throw new ApiError(t("errors.ssoMissingAuthorizationUrl"), { retriable: false, code: "CLIENT_SSO_INVALID_RESPONSE" });
  }
  let finalURL;
  try {
    finalURL = await identity.launchWebAuthFlow({ url: start.authorization_url, interactive: true });
  } catch (error) {
    throw new ApiError(t("errors.ssoCancelled"), { retriable: false, code: "CLIENT_SSO_CANCELLED", serverMessage: error?.message || "" });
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
    throw new ApiError(t("errors.ssoInvalidRedirect"), { retriable: false, code: "CLIENT_SSO_INVALID_REDIRECT" });
  }
  if (actual.origin !== expected.origin || actual.pathname !== expected.pathname) {
    throw new ApiError(t("errors.ssoUnexpectedRedirect"), { retriable: false, code: "CLIENT_SSO_UNEXPECTED_REDIRECT" });
  }
  const providerError = actual.searchParams.get("error");
  if (providerError) {
    const key = providerError === "authorization_cancelled" ? "errors.ssoCancelled" : "errors.ssoProviderFailed";
    throw new ApiError(t(key), { retriable: false, code: `CLIENT_SSO_${providerError.toUpperCase()}` });
  }
  const code = actual.searchParams.get("code");
  if (!code || code.length > 1024) {
    throw new ApiError(t("errors.ssoInvalidCode"), { retriable: false, code: "CLIENT_SSO_INVALID_CODE" });
  }
  return code;
}

async function persistAuthPayload(data) {
  if (!data?.access_token || !data?.refresh_token) {
    throw new ApiError(t("errors.authMissingTokens"), { retriable: false, code: "CLIENT_AUTH_INVALID_RESPONSE" });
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

export async function getPasswordStatus() {
  const result = await apiFetch("/v1/auth/password");
  return { hasPassword: result?.has_password === true };
}

export async function createPassword(password) {
  const result = await apiFetch("/v1/auth/password", {
    method: "POST",
    body: JSON.stringify({ password: String(password || "") })
  });
  return { hasPassword: result?.has_password === true };
}

export async function changePassword(currentPassword, newPassword) {
  const result = await apiFetch("/v1/auth/password", {
    method: "PATCH",
    body: JSON.stringify({
      current_password: String(currentPassword || ""),
      new_password: String(newPassword || "")
    })
  });
  return { hasPassword: result?.has_password === true };
}

export async function apiFetch(path, options = {}, { fetchImpl = fetch, retryAuth = true } = {}) {
  const settings = await loadSettings();
  const session = await chrome.storage.session.get(STORAGE.AUTH_ACCESS);
  const accessToken = session[STORAGE.AUTH_ACCESS];
  if (!accessToken) {
    throw new ApiError(t("errors.signInRequired"), { status: 401, retriable: true, code: "CLIENT_AUTH_REQUIRED" });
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
      throw apiErrorFromResponse(body, response.status);
    }
    if (response.status === 204) return null;
    return unwrapResponse(await safeJSON(response));
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(t("errors.network"), { retriable: true, code: "CLIENT_NETWORK_ERROR" });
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

export async function getVocabularyTopics() {
  const settings = await loadSettings();
  const params = new URLSearchParams({
    source_language: settings.sourceLanguage || "en",
    translation_language: settings.translationLanguage || "vi"
  });
  const result = await apiFetch(`/v1/vocabulary/topics?${params.toString()}`);
  return {
    ...(result || {}),
    items: Array.isArray(result?.items) ? result.items : []
  };
}

export async function getVocabularyTopic(slug) {
  const settings = await loadSettings();
  const params = new URLSearchParams({
    source_language: settings.sourceLanguage || "en",
    translation_language: settings.translationLanguage || "vi"
  });
  return apiFetch(`/v1/vocabulary/topics/${encodeURIComponent(slug)}?${params.toString()}`);
}

export async function saveVocabularyTopicEntries(slug, entryIds = []) {
  const settings = await loadSettings();
  return apiFetch(`/v1/vocabulary/topics/${encodeURIComponent(slug)}/save`, {
    method: "POST",
    body: JSON.stringify({
      source_language: settings.sourceLanguage || "en",
      translation_language: settings.translationLanguage || "vi",
      entry_ids: Array.isArray(entryIds) ? entryIds : []
    })
  });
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

export async function recordPracticeEvent(event) {
  return apiFetch("/v1/practice/events", { method: "POST", body: JSON.stringify(event || {}) });
}

export async function getPracticeMistakes({ domain = "", limit = 20 } = {}) {
  const params = new URLSearchParams({ limit: String(Math.max(1, Math.min(100, Number(limit) || 20))) });
  if (domain) params.set("domain", domain);
  const result = await apiFetch(`/v1/practice/mistakes?${params.toString()}`);
  return { items: Array.isArray(result?.items) ? result.items : [] };
}

export async function getTodaysReading() {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const params = new URLSearchParams({ timezone });
  const result = await apiFetch(`/v1/reading/today?${params.toString()}`);
  return {
    ...(result || {}),
    articles: Array.isArray(result?.articles) ? result.articles : []
  };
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
    throw new ApiError(t("errors.network"), { retriable: true, code: "CLIENT_NETWORK_ERROR" });
  }
  const body = await safeJSON(response);
  if (!response.ok) {
    throw apiErrorFromResponse(body, response.status);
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

export function localizeAPIError(payload, status = 0, i18n = getI18n()) {
  const code = extractErrorCode(payload) || (status ? `HTTP_${status}` : "UNKNOWN_ERROR");
  const serverMessage = extractErrorMessage(payload);
  const key = API_ERROR_KEYS[code] || (code.startsWith("CLIENT_SSO_") ? "errors.ssoProviderFailed" : status >= 500 ? "errors.serverUnavailable" : status === 401 ? "errors.authUnauthorized" : status === 429 ? "errors.rateLimited" : "errors.generic");
  return { code, message: i18n.t(key), serverMessage };
}

function apiErrorFromResponse(payload, status) {
  const localized = localizeAPIError(payload, status);
  return new ApiError(localized.message, {
    status,
    retriable: isRetriableStatus(status),
    code: localized.code,
    serverMessage: localized.serverMessage
  });
}

function isRetriableStatus(status) {
  return status === 401 || status === 408 || status === 429 || status >= 500;
}

function extractErrorCode(payload) {
  if (!payload || typeof payload !== "object") return "";
  return String(payload.error_code || payload.meta?.error_code || "").trim();
}

function extractErrorMessage(payload) {
  if (!payload || typeof payload !== "object") return "";
  return payload.message || payload.error || payload.data?.message || "";
}
