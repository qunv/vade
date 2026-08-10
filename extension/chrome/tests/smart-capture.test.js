import test from "node:test";
import assert from "node:assert/strict";
import { buildSmartIndex, findSmartIndexItem, normalizeSmartTerm } from "../lib/smart-capture.js";

test("smart capture index matches normalized saved vocabulary without a network lookup", () => {
  const index = buildSmartIndex([
    { id: "uv-1", display_text: "  Resilient ", normalized_text: "resilient", primary_meaning: "kiên cường", phonetic: "/rɪˈzɪliənt/", learning_state: "REVIEW", enrichment_status: "READY" }
  ]);
  assert.equal(normalizeSmartTerm("  RESILIENT\n"), "resilient");
  assert.deepEqual(findSmartIndexItem(index, "RESILIENT"), {
    normalized: "resilient",
    id: "uv-1",
    displayText: "  Resilient ",
    primaryMeaning: "kiên cường",
    phonetic: "/rɪˈzɪliənt/",
    learningState: "REVIEW",
    enrichmentStatus: "READY"
  });
  assert.equal(findSmartIndexItem(index, "different"), null);
});

test("smart capture index prefers personal meaning and treats unintroduced vocabulary as New", () => {
  const [item] = buildSmartIndex([{ id: "uv-2", display_text: "ephemeral", custom_meaning: "ngắn ngủi", primary_meaning: "phù du", introduced_at: null }]);
  assert.equal(item.primaryMeaning, "ngắn ngủi");
  assert.equal(item.learningState, "NEW");
});
