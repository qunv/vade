// Topic search reads the full lesson text, so it lives apart from the map:
// the map is imported by Today's coach and must not pull every lesson into the
// start-up bundle.
import { GRAMMAR_TOPICS, type GrammarTopic, type GrammarTopicFilter } from "./map";
import { grammarLessonSearchText } from "./lessons";

export function filterGrammarTopics({
  query = "",
  level = "all",
  sectionId = "all",
}: GrammarTopicFilter = {}): GrammarTopic[] {
  const normalizedQuery = normalizeSearch(query);
  return GRAMMAR_TOPICS.filter((item) => {
    if (level !== "all" && item.level !== level) return false;
    if (sectionId !== "all" && item.sectionId !== sectionId) return false;
    if (!normalizedQuery) return true;
    return normalizeSearch(
      [item.title, item.summary, item.pattern, item.sectionTitle, grammarLessonSearchText(item.id)].join(" "),
    ).includes(normalizedQuery);
  });
}

function normalizeSearch(value: unknown): string {
  return String(value || "")
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase();
}
