import test from "node:test";
import assert from "node:assert/strict";
import {
  IPA_FILTERS,
  IPA_GROUPS,
  IPA_LISTEN_PRACTICE,
  IPA_READ_PRACTICE,
  IPA_SOUNDS,
  filterIPASounds,
  ipaSound,
  localizeIPAValue
} from "../lib/ipa-map.js";

test("IPA learner map covers the common 44-phoneme system exactly once", () => {
  assert.equal(IPA_SOUNDS.length, 44);
  assert.equal(new Set(IPA_SOUNDS.map((item) => item.id)).size, 44);
  assert.equal(new Set(IPA_SOUNDS.map((item) => item.symbol)).size, 44);
  assert.equal(IPA_GROUPS.length, 8);
  assert.equal(IPA_SOUNDS.filter((item) => item.type === "vowel").length, 12);
  assert.equal(IPA_SOUNDS.filter((item) => item.type === "diphthong").length, 8);
  assert.equal(IPA_SOUNDS.filter((item) => item.type === "consonant").length, 24);

  const grouped = IPA_GROUPS.flatMap((group) => IPA_SOUNDS.filter((item) => item.groupId === group.id).map((item) => item.id));
  assert.equal(grouped.length, 44);
  assert.equal(new Set(grouped).size, 44);
});

test("every IPA sound has bilingual articulation guidance and usable examples", () => {
  for (const item of IPA_SOUNDS) {
    assert(localizeIPAValue(item.cue, "en"), `${item.id} missing English cue`);
    assert(localizeIPAValue(item.cue, "vi"), `${item.id} missing Vietnamese cue`);
    assert(item.examples.length >= 2, `${item.id} needs at least two example words`);
    for (const entry of item.examples) {
      assert(entry.word && entry.ipa, `${item.id} has an incomplete example`);
      assert(entry.ipa.startsWith("/") && entry.ipa.endsWith("/"), `${item.id} example IPA should be delimited`);
    }
    if (item.contrast) {
      assert(item.contrast.symbol && item.contrast.word && item.contrast.ipa);
      assert(localizeIPAValue(item.contrast.note, "en"));
      assert(localizeIPAValue(item.contrast.note, "vi"));
    }
  }
});

test("IPA filters keep vowels, diphthongs and consonants separate", () => {
  assert.deepEqual(IPA_FILTERS, ["all", "vowels", "diphthongs", "consonants"]);
  assert.equal(filterIPASounds("all").length, 44);
  assert.equal(filterIPASounds("vowels").length, 12);
  assert.equal(filterIPASounds("diphthongs").length, 8);
  assert.equal(filterIPASounds("consonants").length, 24);
  assert.equal(filterIPASounds("unknown").length, 44);
});

test("IPA practice decks only reference valid sounds and contain one valid answer", () => {
  assert(IPA_LISTEN_PRACTICE.length >= 8);
  assert(IPA_READ_PRACTICE.length >= 8);
  for (const challenge of IPA_LISTEN_PRACTICE) {
    assert(ipaSound(challenge.answerId), `unknown listen answer ${challenge.answerId}`);
    assert(challenge.choices.includes(challenge.answerId));
    assert.equal(new Set(challenge.choices).size, challenge.choices.length);
    for (const choice of challenge.choices) assert(ipaSound(choice), `unknown listen choice ${choice}`);
  }
  for (const challenge of IPA_READ_PRACTICE) {
    assert(challenge.prompt.startsWith("/") && challenge.prompt.endsWith("/"));
    assert(challenge.choices.includes(challenge.answer));
    assert.equal(new Set(challenge.choices).size, challenge.choices.length);
  }
});

test("high-confusion learner anchors are explicitly modeled", () => {
  assert.equal(ipaSound("theta").symbol, "/θ/");
  assert.equal(ipaSound("theta").contrast.symbol, "/s/");
  assert.equal(ipaSound("i-short").contrast.symbol, "/iː/");
  assert.equal(ipaSound("w").contrast.symbol, "/v/");
});
