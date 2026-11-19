export type GrammarTab = "learn" | "practice" | "produce";
export const GRAMMAR_TABS: readonly GrammarTab[] = ["learn", "practice", "produce"];

/** Route for the Grammar screen: a topic wins over a group; `learn` is the default tab. */
export function grammarPath({
  topicId = "",
  groupId = "",
  tab = "learn",
}: {
  topicId?: string;
  groupId?: string;
  tab?: GrammarTab;
} = {}): string {
  const base = topicId
    ? `/grammar/${encodeURIComponent(topicId)}`
    : groupId
      ? `/grammar/group/${encodeURIComponent(groupId)}`
      : "/grammar";
  return tab === "learn" ? base : `${base}?tab=${tab}`;
}
