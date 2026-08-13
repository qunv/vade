export const STORAGE = Object.freeze({
  SETTINGS: "settings",
  INSTALLATION_ID: "installationId",
  INSTALLATION_KEY: "installationKey",
  OUTBOX: "captureOutbox",
  FAILED_OUTBOX: "captureFailedOutbox",
  AUTH_ACCESS: "auth.access",
  AUTH_REFRESH: "auth.refresh",
  USER: "user",
  ACTIVE_REVIEW_CARD: "activeReviewCard",
  NOTIFICATION_REVIEW_CARD: "notificationReviewCard",
  ACTIVE_STUDY_SESSION: "activeStudySession",
  LAST_STUDY_SUMMARY: "lastStudySummary",
  SMART_INDEX: "smartCaptureIndex"
});

export const DEFAULT_SETTINGS = Object.freeze({
  apiBaseUrl: "http://localhost:18081",
  sourceLanguage: "en",
  translationLanguage: "vi",
  savePageUrl: true,
  savePageTitle: true,
  saveContext: true,
  smartCaptureEnabled: false,
  themeMode: "system",
  uiLocale: "system"
});

export const MENU_CAPTURE_SELECTION = "vade-capture-selection";
export const MAX_OUTBOX_ITEMS = 500;
