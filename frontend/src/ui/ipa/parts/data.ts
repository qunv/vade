import { useQuery } from "@tanstack/react-query";
import { getHome, getLearningPreferences } from "../../../core/api/vade";
import { recordPracticeEvent } from "../../../core/api/library";
import { recentSpeakingWords } from "../../../core/ipa/speaking";
import type { MistakeSummary, PracticeEvent } from "../../../core/learning/signals";
import { usePlatform } from "../../PlatformContext";

const NONE: readonly MistakeSummary[] = [];
const NO_WORDS: readonly string[] = [];

export type MistakeDomain = "PRONUNCIATION" | "LISTENING" | "SPEAKING" | "GRAMMAR";

/** Mistake evidence per domain; failures count as "no evidence" so the lab never blocks on it. */
export function useIpaMistakes(domain: MistakeDomain) {
  const { api } = usePlatform();
  const query = useQuery({
    queryKey: ["ipa-mistakes", domain],
    queryFn: async (): Promise<readonly MistakeSummary[]> => {
      try {
        const response = await api.request<{ items?: MistakeSummary[] | null }>(
          `/v1/practice/mistakes?domain=${domain}&limit=50`,
        );
        return Array.isArray(response?.items) ? response.items : NONE;
      } catch {
        return NONE;
      }
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  return { ready: query.isSuccess, items: query.data ?? NONE };
}

/** The learner's preferred English pronunciation locale (defaults to en-US, also when the request fails). */
export function usePronunciationLocale() {
  const { api } = usePlatform();
  const query = useQuery({
    queryKey: ["ipa-preferences"],
    queryFn: async (): Promise<string> => {
      try {
        return (await getLearningPreferences(api)).preferred_pronunciation_locale || "en-US";
      } catch {
        return "en-US";
      }
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  return { ready: query.isSuccess, locale: query.data ?? "en-US" };
}

/** Recently saved words that the speaking prompt can suggest weaving in. */
export function useRecentWords() {
  const { api } = usePlatform();
  const query = useQuery({
    queryKey: ["ipa-recent-words"],
    queryFn: async (): Promise<readonly string[]> => {
      try {
        return recentSpeakingWords(await getHome(api));
      } catch {
        return NO_WORDS;
      }
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  return { ready: query.isSuccess, words: query.data ?? NO_WORDS };
}

/** Fire-and-forget practice events: unscored, never a review, failures are swallowed. */
export function useRecordPractice() {
  const { api } = usePlatform();
  return (event: PracticeEvent) => {
    void recordPracticeEvent(api, event).catch(() => {});
  };
}
