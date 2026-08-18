import test from "node:test";
import assert from "node:assert/strict";
import { estimateStudyMinutes } from "../lib/today.js";

test("Today estimates review commitment conservatively without fake precision", () => {
  assert.equal(estimateStudyMinutes({ count: 12, mode: "review" }), 6);
  assert.equal(estimateStudyMinutes({ count: 5, mode: "new" }), 4);
});

test("Today prefers the learner's observed session pace when enough evidence exists", () => {
  assert.equal(estimateStudyMinutes({ count: 6, sessionStatus: { stats: { answered: 3, durationMs: 120000 } } }), 4);
  assert.equal(estimateStudyMinutes({ count: 6, lastSummary: { total: 4, durationMs: 200000 } }), 5);
});

test("Today ignores one-card noise and bounds implausible timing history", () => {
  assert.equal(estimateStudyMinutes({ count: 4, sessionStatus: { stats: { answered: 1, durationMs: 300000 } } }), 2);
  assert.equal(estimateStudyMinutes({ count: 4, lastSummary: { total: 4, durationMs: 4000 } }), 1);
  assert.equal(estimateStudyMinutes({ count: 2, lastSummary: { total: 2, durationMs: 900000 } }), 3);
});
