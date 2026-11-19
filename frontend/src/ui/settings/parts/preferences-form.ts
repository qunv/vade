// Draft model for the server-backed preferences form (Study, Reminders, Advanced).
// Ported from the form handling in extension/chrome/lib/app-secondary-views.js; the web has no
// API URL, Smart Capture or capture-privacy fields.
import type { LearningPreferences, ReminderPreferences } from "../../../core/api/vade";

export interface PreferencesForm {
  newCardsPerDay: string;
  reviewGoalPerDay: string;
  pronunciationLocale: string;
  autoPlayPronunciation: boolean;
  adaptiveCards: boolean;
  productiveRecall: boolean;
  clozePractice: boolean;
  listeningPractice: boolean;
  typingPractice: boolean;
  desiredRetention: string;
  reminderEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  timezone: string;
  maxNotificationsPerDay: string;
  minIntervalMinutes: string;
}

export interface PreferencePatches {
  learning?: Partial<LearningPreferences>;
  reminder?: ReminderPreferences;
}

const truthy = (value: unknown) => value === true;
const text = (value: unknown, fallback: string) => (typeof value === "string" && value ? value : fallback);
const count = (value: unknown, fallback: number) => (typeof value === "number" && value ? value : fallback);

export function formFromServer(
  learning: LearningPreferences,
  reminder: ReminderPreferences,
  deviceTimezone: string,
): PreferencesForm {
  const retention = count(learning.desired_retention, 0.9);
  return {
    newCardsPerDay: String(Number(learning.new_cards_per_day || 0)),
    reviewGoalPerDay: String(count(learning.review_goal_per_day, 30)),
    pronunciationLocale: text(learning.preferred_pronunciation_locale, "en-US"),
    autoPlayPronunciation: truthy(learning.auto_play_pronunciation),
    adaptiveCards: learning.adaptive_cards_enabled !== false,
    productiveRecall: truthy(learning.productive_recall_enabled),
    clozePractice: truthy(learning.cloze_practice_enabled),
    listeningPractice: truthy(learning.listening_practice_enabled),
    typingPractice: truthy(learning.typing_practice_enabled),
    desiredRetention: retention.toFixed(2),
    reminderEnabled: truthy(reminder.enabled),
    quietHoursStart: reminder.quiet_hours_start ?? "",
    quietHoursEnd: reminder.quiet_hours_end ?? "",
    timezone: text(reminder.timezone, deviceTimezone || "UTC"),
    maxNotificationsPerDay: String(count(reminder.max_notifications_per_day, 12)),
    minIntervalMinutes: String(count(reminder.min_interval_minutes, 30)),
  };
}

const LEARNING_KEYS = [
  "newCardsPerDay",
  "reviewGoalPerDay",
  "pronunciationLocale",
  "autoPlayPronunciation",
  "adaptiveCards",
  "productiveRecall",
  "clozePractice",
  "listeningPractice",
  "typingPractice",
  "desiredRetention",
] as const satisfies readonly (keyof PreferencesForm)[];

const REMINDER_KEYS = [
  "reminderEnabled",
  "quietHoursStart",
  "quietHoursEnd",
  "timezone",
  "maxNotificationsPerDay",
  "minIntervalMinutes",
] as const satisfies readonly (keyof PreferencesForm)[];

const differs = (keys: readonly (keyof PreferencesForm)[], a: PreferencesForm, b: PreferencesForm) =>
  keys.some((key) => a[key] !== b[key]);

/** Only the groups the user touched are sent; the language pair is kept from the server record. */
export function patchesFor(
  form: PreferencesForm,
  base: PreferencesForm,
  learning: LearningPreferences,
): PreferencePatches {
  const patches: PreferencePatches = {};
  if (differs(LEARNING_KEYS, form, base)) {
    patches.learning = {
      new_cards_per_day: Number(form.newCardsPerDay),
      review_goal_per_day: Number(form.reviewGoalPerDay),
      preferred_source_language: text(learning.preferred_source_language, "en"),
      preferred_target_language: text(learning.preferred_target_language, "vi"),
      preferred_pronunciation_locale: form.pronunciationLocale,
      desired_retention: Number(form.desiredRetention),
      auto_play_pronunciation: form.autoPlayPronunciation,
      productive_recall_enabled: form.productiveRecall,
      cloze_practice_enabled: form.clozePractice,
      listening_practice_enabled: form.listeningPractice,
      typing_practice_enabled: form.typingPractice,
      adaptive_cards_enabled: form.adaptiveCards,
    };
  }
  if (differs(REMINDER_KEYS, form, base)) {
    patches.reminder = {
      enabled: form.reminderEnabled,
      timezone: form.timezone,
      quiet_hours_start: form.quietHoursStart,
      quiet_hours_end: form.quietHoursEnd,
      max_notifications_per_day: Number(form.maxNotificationsPerDay),
      min_interval_minutes: Number(form.minIntervalMinutes),
    };
  }
  return patches;
}

export const isDirty = (form: PreferencesForm, base: PreferencesForm) =>
  differs(LEARNING_KEYS, form, base) || differs(REMINDER_KEYS, form, base);
