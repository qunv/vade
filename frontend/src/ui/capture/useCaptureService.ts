import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { networkError } from "../../core/api/errors";
import { createCaptureService, type CaptureService } from "../../core/capture/capture-service";
import { useAuthState } from "../auth";
import { usePlatform } from "../PlatformContext";

export async function refreshReadingCaptureState(queryClient: QueryClient, sent: number) {
  if (sent > 0) {
    void queryClient.invalidateQueries({ queryKey: ["library"] });
    void queryClient.invalidateQueries({ queryKey: ["home"] });
    await queryClient.invalidateQueries({ queryKey: ["reading-today"] });
  }
  await queryClient.invalidateQueries({ queryKey: ["reading-capture-outbox"] });
}

/** The signed-in user's capture service; queued captures flush on start and when back online. */
export function useCaptureService(): CaptureService | null {
  const platform = usePlatform();
  const state = useAuthState();
  const userId = state.status === "signedIn" ? state.user.id : null;
  const service = useMemo(() => {
    if (!userId) return null;
    return createCaptureService({
      api: {
        request(path, init) {
          const current = platform.auth.getState();
          if (current.status !== "signedIn" || current.user.id !== userId) return Promise.reject(networkError());
          return platform.api.request(path, init);
        },
      },
      outboxStorage: platform.studyStorage(userId).outbox,
      languages: () => platform.settings.get(),
      appVersion: platform.version,
      withOutboxLock: (run) =>
        navigator.locks ? navigator.locks.request(`vade-capture-outbox:${userId}`, run) : run(),
    });
  }, [platform, userId]);

  return service;
}

/** Keeps queued captures syncing while the learner is on any web screen. */
export function CaptureSync() {
  const service = useCaptureService();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!service) return;
    const flush = () =>
      void service
        .flush()
        .then(({ sent }) => refreshReadingCaptureState(queryClient, sent))
        .catch(() => undefined);
    flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, [service, queryClient]);

  return null;
}
