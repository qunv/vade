# IPA, listening & speaking — Page contract

Inherits [DESIGN.md](../../../DESIGN.md) and the [implementation reference](../MASTER.md). Current verification: [UI_REVAMP_QA.md](../../../docs/product-design/UI_REVAMP_QA.md).

- Preserve `#/ipa` and `?tab=explore|practice|listening|speaking`. Narrow navigation uses IPA / Âm; the page remains IPA & pronunciation.
- Lavender identifies the subject and selected sound; charts, transcripts and practice stay on clean surfaces.
- Keep the 44-sound map, groups/filters, articulation cues, minimal pairs, listen/read challenges, Listening Lab and guided speaking.
- IPA symbols allow system Noto Sans/DejaVu Sans fallback for complete glyph coverage. Do not use the UI font to force unsupported IPA glyphs.
- Audio is user-initiated and has status/error feedback. Current guided speaking uses self-check and does not record or request microphone access; do not invent automatic pronunciation scores.
- Keyboard tab behavior comes from the shared manual-activation tab helper.
- Cases: sound map/detail, practice/result, listening/dictation/shadowing, speaking plan/self-check/completion. Real runtime covers these flows; visual fixture report includes their entry states.
