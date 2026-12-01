// Error mapping ported from extension/chrome/lib/api.js. The server sends a stable
// error_code; the UI shows localized copy for it and keeps the server text as detail.
const API_ERROR_KEYS: Readonly<Record<string, string>> = Object.freeze({
  CLIENT_NETWORK_ERROR: "errors.network",
  CLIENT_AUTH_REQUIRED: "errors.signInRequired",
  CLIENT_AUTH_INVALID_RESPONSE: "errors.authMissingTokens",
  CLIENT_SSO_INVALID_RESPONSE: "errors.ssoMissingAuthorizationUrl",
  CLIENT_SSO_CANCELLED: "errors.ssoCancelled",
  CLIENT_SSO_AUTHORIZATION_CANCELLED: "errors.ssoCancelled",
  CLIENT_SSO_INVALID_CODE: "errors.ssoInvalidCode",
  CLIENT_EXTENSION_UPDATE_REQUIRED: "errors.extensionUpdateRequired",
  CLIENT_PASSWORD_TOO_LONG: "auth.passwordTooLong",
  AUTH_INVALID_SIGNUP: "errors.authInvalidSignup",
  AUTH_EMAIL_EXISTS: "errors.authEmailExists",
  AUTH_INVALID_SIGNIN: "errors.authInvalidSignin",
  AUTH_INVALID_CREDENTIALS: "errors.authInvalidCredentials",
  AUTH_INVALID_PASSWORD_SETUP: "errors.authInvalidPasswordSetup",
  AUTH_PASSWORD_ALREADY_SET: "errors.authPasswordAlreadySet",
  AUTH_PASSWORD_SETUP_FAILED: "errors.authPasswordSetupFailed",
  AUTH_PASSWORD_PROOF_REQUIRED: "settings.verifyPasswordSetup",
  AUTH_PASSWORD_STATUS_FAILED: "errors.authPasswordStatusFailed",
  AUTH_INVALID_PASSWORD_CHANGE: "errors.authInvalidPasswordChange",
  AUTH_CURRENT_PASSWORD_INVALID: "errors.authCurrentPasswordInvalid",
  AUTH_PASSWORD_NOT_SET: "errors.authPasswordNotSet",
  AUTH_PASSWORD_CHANGE_FAILED: "errors.authPasswordChangeFailed",
  AUTH_INVALID_REFRESH: "errors.authUnauthorized",
  AUTH_UNAUTHORIZED: "errors.authUnauthorized",
  AUTH_WEB_SESSION_MISSING: "errors.authUnauthorized",
  AUTH_WEB_SESSION_INVALID: "errors.authUnauthorized",
  AUTH_HANDOFF_INVALID: "web.handoff.failed",
  AUTH_HANDOFF_EXPIRED: "web.handoff.failed",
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
  VOCAB_CAPTURE_IDEMPOTENCY_CONFLICT: "errors.vocabCaptureReplayConflict",
  VOCAB_REVIEW_IDEMPOTENCY_CONFLICT: "errors.vocabReviewReplayConflict",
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
  READING_UNAVAILABLE: "errors.readingUnavailable",
});

export interface ApiErrorInit {
  status?: number;
  code: string;
  serverMessage?: string;
}

/**
 * Carries a machine code and an i18n key rather than display text, so the
 * message follows the UI language at render time.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly messageKey: string;
  readonly serverMessage: string;
  readonly retriable: boolean;

  constructor({ status = 0, code, serverMessage = "" }: ApiErrorInit) {
    super(code);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.serverMessage = serverMessage;
    this.messageKey = errorMessageKey(code, status);
    this.retriable = status === 0 || status === 401 || status === 408 || status === 429 || status >= 500;
  }
}

export function errorMessageKey(code: string, status = 0): string {
  const key = API_ERROR_KEYS[code];
  if (key) return key;
  if (code.startsWith("CLIENT_SSO_")) return "errors.ssoProviderFailed";
  if (status >= 500) return "errors.serverUnavailable";
  if (status === 401) return "errors.authUnauthorized";
  if (status === 429) return "errors.rateLimited";
  return "errors.generic";
}

export function apiErrorFromResponse(payload: unknown, status: number): ApiError {
  return new ApiError({
    status,
    code: extractErrorCode(payload) || (status ? `HTTP_${status}` : "UNKNOWN_ERROR"),
    serverMessage: extractErrorMessage(payload),
  });
}

export function networkError(): ApiError {
  return new ApiError({ code: "CLIENT_NETWORK_ERROR" });
}

/** The i18n key for any thrown value, so UIs never show raw exceptions. */
export function messageKeyFor(error: unknown): string {
  return error instanceof ApiError ? error.messageKey : "errors.generic";
}

function extractErrorCode(payload: unknown): string {
  if (!isRecord(payload)) return "";
  const meta = isRecord(payload.meta) ? payload.meta : {};
  return String(payload.error_code ?? meta.error_code ?? "").trim();
}

function extractErrorMessage(payload: unknown): string {
  if (!isRecord(payload)) return "";
  const data = isRecord(payload.data) ? payload.data : {};
  const message = payload.message ?? payload.error ?? data.message;
  return typeof message === "string" ? message : "";
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
