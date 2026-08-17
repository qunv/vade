import test from "node:test";
import assert from "node:assert/strict";
import { DICTATION_DRILLS, MINIMAL_PAIR_DRILLS, SHADOWING_DRILLS, compareDictation, listeningTargetLabel, normalizeDictation } from "../lib/listening-lab.js";
import { speakTextAtRate } from "../lib/pronunciation.js";

test("minimal-pair drills do not teach a fixed answer position", () => {
  assert.equal(MINIMAL_PAIR_DRILLS.length, 8);
  assert.equal(new Set(MINIMAL_PAIR_DRILLS.map((item) => item.id)).size, MINIMAL_PAIR_DRILLS.length);
  const leftAnswers = MINIMAL_PAIR_DRILLS.filter((item) => item.answer === item.left.word).length;
  const rightAnswers = MINIMAL_PAIR_DRILLS.filter((item) => item.answer === item.right.word).length;
  assert(leftAnswers > 0 && rightAnswers > 0);
  for (const item of MINIMAL_PAIR_DRILLS) assert([item.left.word, item.right.word].includes(item.answer));
});

test("dictation normalization is strict about words but tolerant of case and punctuation", () => {
  assert.equal(normalizeDictation("  She WORKS at the office! "), "she works at the office");
  assert.equal(compareDictation("She works at the office on Fridays", "She works at the office on Fridays.").correct, true);
});

test("dictation alignment isolates an omitted word instead of cascading every later token", () => {
  const comparison = compareDictation("She works at office on Fridays", "She works at the office on Fridays.");
  assert.equal(comparison.correct, false);
  const the = comparison.tokens.find((item) => item.expected === "the");
  const office = comparison.tokens.find((item) => item.expected === "office");
  const fridays = comparison.tokens.find((item) => item.expected === "fridays");
  assert.equal(the.match, false);
  assert.equal(office.match, true);
  assert.equal(fridays.match, true);
});

test("listening content progresses from contrast to sentence capture and shadowing", () => {
  assert.equal(DICTATION_DRILLS.length, 8);
  assert(SHADOWING_DRILLS.length >= 6);
  assert(DICTATION_DRILLS.every((item) => item.sentence.split(" ").length >= 5 && item.hint.en && item.hint.vi));
  assert(SHADOWING_DRILLS.every((item) => item.chunks.length >= 2 && item.focus.en && item.focus.vi));
  assert.match(listeningTargetLabel("pair:i-short-i-long"), /ship\/sheep/);
  assert.match(listeningTargetLabel("dictation:articles"), /Dictation/i);
});

test("slow replay clamps speech rate without changing the selected English locale", () => {
  const previous = globalThis.SpeechSynthesisUtterance;
  class FakeUtterance { constructor(value) { this.text = value; this.lang = ""; this.rate = 1; } }
  globalThis.SpeechSynthesisUtterance = FakeUtterance;
  let spoken = null;
  const speech = { cancel() {}, speak(value) { spoken = value; } };
  try {
    assert.equal(speakTextAtRate("Could you send it?", "en", "en-GB", 0.78, speech), true);
    assert.equal(spoken.lang, "en-GB");
    assert.equal(spoken.rate, 0.78);
  } finally {
    globalThis.SpeechSynthesisUtterance = previous;
  }
});
