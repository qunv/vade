import { describe, expect, it } from "vitest";
import {
  IPA_FILTERS,
  IPA_GROUPS,
  IPA_LISTEN_PRACTICE,
  IPA_READ_PRACTICE,
  IPA_SOUNDS,
  filterIPASounds,
  ipaSound,
  localizeIPAValue,
} from "./map";

describe("IPA map", () => {
  it("IPA learner map covers the common 44-phoneme system exactly once", () => {
    expect(IPA_SOUNDS.length).toBe(44);
    expect(new Set(IPA_SOUNDS.map((item) => item.id)).size).toBe(44);
    expect(new Set(IPA_SOUNDS.map((item) => item.symbol)).size).toBe(44);
    expect(IPA_GROUPS.length).toBe(8);
    expect(IPA_SOUNDS.filter((item) => item.type === "vowel").length).toBe(12);
    expect(IPA_SOUNDS.filter((item) => item.type === "diphthong").length).toBe(8);
    expect(IPA_SOUNDS.filter((item) => item.type === "consonant").length).toBe(24);

    const grouped = IPA_GROUPS.flatMap((group) =>
      IPA_SOUNDS.filter((item) => item.groupId === group.id).map((item) => item.id),
    );
    expect(grouped.length).toBe(44);
    expect(new Set(grouped).size).toBe(44);
  });

  it("every IPA sound has bilingual articulation guidance and usable examples", () => {
    for (const item of IPA_SOUNDS) {
      expect(localizeIPAValue(item.cue, "en"), `${item.id} missing English cue`).toBeTruthy();
      expect(localizeIPAValue(item.cue, "vi"), `${item.id} missing Vietnamese cue`).toBeTruthy();
      expect(item.examples.length >= 2, `${item.id} needs at least two example words`).toBeTruthy();
      for (const entry of item.examples) {
        expect(entry.word && entry.ipa, `${item.id} has an incomplete example`).toBeTruthy();
        expect(
          entry.ipa.startsWith("/") && entry.ipa.endsWith("/"),
          `${item.id} example IPA should be delimited`,
        ).toBeTruthy();
      }
      if (item.contrast) {
        expect(item.contrast.symbol && item.contrast.word && item.contrast.ipa).toBeTruthy();
        expect(localizeIPAValue(item.contrast.note, "en")).toBeTruthy();
        expect(localizeIPAValue(item.contrast.note, "vi")).toBeTruthy();
      }
    }
  });

  it("IPA filters keep vowels, diphthongs and consonants separate", () => {
    expect(IPA_FILTERS).toStrictEqual(["all", "vowels", "diphthongs", "consonants"]);
    expect(filterIPASounds("all").length).toBe(44);
    expect(filterIPASounds("vowels").length).toBe(12);
    expect(filterIPASounds("diphthongs").length).toBe(8);
    expect(filterIPASounds("consonants").length).toBe(24);
    expect(filterIPASounds("unknown").length).toBe(44);
  });

  it("IPA practice decks only reference valid sounds and contain one valid answer", () => {
    expect(IPA_LISTEN_PRACTICE.length >= 8).toBeTruthy();
    expect(IPA_READ_PRACTICE.length >= 8).toBeTruthy();
    for (const challenge of IPA_LISTEN_PRACTICE) {
      expect(ipaSound(challenge.answerId), `unknown listen answer ${challenge.answerId}`).toBeTruthy();
      expect(challenge.choices.includes(challenge.answerId)).toBeTruthy();
      expect(new Set(challenge.choices).size).toBe(challenge.choices.length);
      for (const choice of challenge.choices) expect(ipaSound(choice), `unknown listen choice ${choice}`).toBeTruthy();
    }
    for (const challenge of IPA_READ_PRACTICE) {
      expect(challenge.prompt.startsWith("/") && challenge.prompt.endsWith("/")).toBeTruthy();
      expect(challenge.choices.includes(challenge.answer)).toBeTruthy();
      expect(new Set(challenge.choices).size).toBe(challenge.choices.length);
    }
  });

  it("high-confusion learner anchors are explicitly modeled", () => {
    expect(ipaSound("theta")?.symbol).toBe("/θ/");
    expect(ipaSound("theta")?.contrast?.symbol).toBe("/s/");
    expect(ipaSound("i-short")?.contrast?.symbol).toBe("/iː/");
    expect(ipaSound("w")?.contrast?.symbol).toBe("/v/");
  });
});
