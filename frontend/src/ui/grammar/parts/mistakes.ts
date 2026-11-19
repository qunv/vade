import { useQuery } from "@tanstack/react-query";
import type { MistakeSummary } from "../../../core/learning/signals";
import { usePlatform } from "../../PlatformContext";

const NONE: readonly MistakeSummary[] = [];

/** Mistake evidence per domain; failures count as "no evidence" so Grammar never blocks on it. */
function useMistakes(domain: "GRAMMAR" | "WRITING") {
  const { api } = usePlatform();
  return useQuery({
    queryKey: ["grammar-mistakes", domain],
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
}

export function useGrammarMistakes() {
  const grammar = useMistakes("GRAMMAR");
  const writing = useMistakes("WRITING");
  return {
    ready: grammar.isSuccess && writing.isSuccess,
    grammar: grammar.data ?? NONE,
    writing: writing.data ?? NONE,
  };
}
