// Ported from extension/chrome/tests/review.test.js.
import { describe, expect, it } from "vitest";
import { createI18n } from "../i18n/i18n";
import {
  buildReviewPresentation,
  buildReviewSubmission,
  clozePrompt,
  formatDueRelative,
  formatDueRelativeInline,
  formatNextReviewFeedback,
  formatReviewInterval,
  notificationOptions,
  reviewEmptyMessage,
  selectReviewAlarmTime,
} from "./review";

const en = createI18n("en");
const vi = createI18n("vi");

describe("review", () => {
  it("review alarm uses server notify_at and honors disabled delivery", () => {
    const now = Date.parse("2026-08-08T14:00:00Z");
    expect(selectReviewAlarmTime({ notifications_enabled: false, notify_at: "2026-08-08T15:00:00Z" }, now)).toBeNull();
    expect(selectReviewAlarmTime({ notifications_enabled: true, notify_at: null }, now)).toBeNull();
    expect(selectReviewAlarmTime({ notifications_enabled: true, notify_at: "2026-08-08T15:00:00Z" }, now)).toBe(
      Date.parse("2026-08-08T15:00:00Z"),
    );
    expect(selectReviewAlarmTime({ notifications_enabled: true, notify_at: "2026-08-08T13:00:00Z" }, now)).toBe(
      now + 1000,
    );
  });

  it("review submission preserves server schedule version", () => {
    const submission = buildReviewSubmission({ card_id: "card-a", schedule_version: 7 }, 3, {
      installationId: "install-a",
      clientReviewId: "review-a",
      reviewedAt: "2026-08-08T14:00:00Z",
      durationMs: 1234,
    });
    expect(submission.cardId).toBe("card-a");
    expect(submission.payload.client_review_id).toBe("review-a");
    expect(submission.payload.rating).toBe(3);
    expect(submission.payload.schedule_version).toBe(7);
    expect(submission.payload.duration_ms).toBe(1234);
    expect(() => buildReviewSubmission({ card_id: "c", schedule_version: 0 }, 3)).toThrow(/schedule version/);
    expect(() => buildReviewSubmission({ card_id: "c", schedule_version: 1 }, 5)).toThrow(/1..4/);
  });

  it("server preview intervals render compactly without client scheduling", () => {
    const now = Date.parse("2026-08-09T12:00:00Z");
    expect(formatReviewInterval(en, { due_at: "2026-08-09T12:06:00Z" }, now)).toBe("6m");
    expect(formatReviewInterval(en, { due_at: "2026-08-11T12:00:00Z" }, now)).toBe("2d");
  });

  it("adaptive review presentations hide English answers before reveal", () => {
    const base = {
      card_id: "c",
      schedule_version: 1,
      display_text: "resilient",
      primary_meaning: "kiên cường",
      phonetic: "/rɪˈzɪliənt/",
      part_of_speech: "adjective",
      context_sentence: "The economy remained resilient during the crisis.",
    };
    const recognition = buildReviewPresentation(en, { ...base, card_type: "RECALL_MEANING" });
    expect(recognition.prompt).toBe("resilient");
    expect(recognition.answer).toBe("kiên cường");
    expect(recognition.canPronounceBeforeReveal).toBe(true);
    const productive = buildReviewPresentation(en, { ...base, card_type: "RECALL_TERM" });
    expect(productive.prompt).toBe("kiên cường");
    expect(productive.answer).toBe("resilient");
    expect(productive.canPronounceBeforeReveal).toBe(false);
    expect(productive.hint).not.toMatch(/resilient/i);
    const cloze = buildReviewPresentation(en, { ...base, card_type: "CLOZE" });
    expect(cloze.answer).toBe("resilient");
    expect(cloze.prompt).toMatch(/______/);
    expect(cloze.prompt).not.toMatch(/\bresilient\b/i);
    expect(cloze.canPronounceBeforeReveal).toBe(false);
  });

  it("cloze prompt is deterministic when source context is incomplete", () => {
    expect(clozePrompt(en, "No exact token here.", "resilient")).toBe("______ · No exact token here.");
    expect(clozePrompt(en, null, "resilient")).toBe("Recall the missing term: ______");
  });

  it("system notification is privacy generic", () => {
    const options = notificationOptions(en, "icon.png");
    expect(options.title).toBe("Vade review is ready");
    expect(options.message).toBe("You have vocabulary due for review.");
    expect(options.iconUrl).toBe("icon.png");
    expect(options.title + options.message).not.toMatch(/display_text|meaning|context/i);
  });

  it("Vietnamese review formatters localize relative time, ratings and empty states without changing due_at", () => {
    const now = Date.parse("2026-08-11T12:00:00Z");
    const dueAt = "2026-08-15T12:00:00Z";
    expect(formatReviewInterval(vi, { due_at: dueAt }, now)).toBe("4ng");
    expect(formatDueRelative(vi, dueAt, now)).toBe("Sau 4ng");
    expect(formatDueRelativeInline(vi, dueAt, now)).toBe("sau 4ng");
    expect(formatNextReviewFeedback(vi, { due_at: dueAt }, 3, now)).toMatch(/^Tốt · Ôn lại sau 4ng · /);
    expect(reviewEmptyMessage(vi, "notification-stale", true)).toMatch(/không còn đến hạn/i);
    expect(clozePrompt(vi, null, "resilient")).toBe("Nhớ lại từ còn thiếu: ______");
  });

  it("system notification uses the selected UI locale without exposing vocabulary", () => {
    const options = notificationOptions(vi, "icon.png");
    expect(options.title).toBe("Đã đến lúc ôn với Vade");
    expect(options.message).toBe("Bạn có từ vựng đến hạn cần ôn.");
    expect(options.title + options.message).not.toMatch(/resilient|display_text|context/i);
  });

  it("authoritative review result becomes clear next-review feedback", () => {
    const now = Date.parse("2026-08-11T12:00:00Z");
    expect(formatDueRelative(en, "2026-08-15T12:00:00Z", now)).toBe("In 4d");
    expect(formatNextReviewFeedback(en, { due_at: "2026-08-15T12:00:00Z" }, 3, now)).toMatch(
      /^Good · Next review in 4d · /,
    );
    expect(reviewEmptyMessage(en, "notification-stale", true)).toBe(
      "This reminder is no longer due. Your schedule changed before the notification was opened.",
    );
    expect(reviewEmptyMessage(en, "notification-error", true)).toMatch(/could not load/i);
  });
});
