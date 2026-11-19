import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { createCaptureService, type CaptureService } from "../../core/capture/capture-service";
import { useAuthState } from "../auth";
import { usePlatform } from "../PlatformContext";

/** The signed-in user's capture service; queued captures flush on start and when back online. */
export function useCaptureService(): CaptureService | null {
  const platform = usePlatform();
  const state = useAuthState();
  const queryClient = useQueryClient();
  const userId = state.status === "signedIn" ? state.user.id : null;
  const service = useMemo(() => {
    if (!userId) return null;
    return createCaptureService({
      api: platform.api,
      outboxStorage: platform.studyStorage(userId).outbox,
      languages: () => platform.settings.get(),
      appVersion: platform.version,
    });
  }, [platform, userId]);

  useEffect(() => {
    if (!service) return;
    const flush = () =>
      void service
        .flush()
        .then(({ sent }) => {
          // Words saved offline just reached the server: show them.
          if (sent > 0) void queryClient.invalidateQueries({ queryKey: ["library"] });
          if (sent > 0) void queryClient.invalidateQueries({ queryKey: ["home"] });
        })
        .catch(() => undefined);
    flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, [service, queryClient]);

  return service;
}
