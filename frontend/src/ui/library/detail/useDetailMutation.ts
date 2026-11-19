import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { ApiError, messageKeyFor } from "../../../core/api/errors";
import { useToast } from "../../components/Toast";
import { useI18n } from "../../i18n";

/**
 * Runs a vocabulary mutation: refreshes the detail/library/home queries on
 * success, and maps a library version conflict to a toast plus a refetch.
 * Resolves true when the mutation succeeded.
 */
export function useDetailMutation(id: string) {
  const { t } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();

  const refresh = useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["vocabulary", id] }),
        queryClient.invalidateQueries({ queryKey: ["library"] }),
        queryClient.invalidateQueries({ queryKey: ["home"] }),
      ]),
    [queryClient, id],
  );

  return useCallback(
    async (action: () => Promise<unknown>, successMessage?: string): Promise<boolean> => {
      try {
        await action();
        await refresh();
        if (successMessage) toast(successMessage, "success");
        return true;
      } catch (error) {
        if (error instanceof ApiError && error.code === "VOCAB_LIBRARY_CONFLICT") {
          toast(t("word.conflict"), "error");
          await refresh();
        } else {
          toast(t(messageKeyFor(error)), "error");
        }
        return false;
      }
    },
    [refresh, toast, t],
  );
}
