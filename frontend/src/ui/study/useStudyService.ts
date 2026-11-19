import { useEffect, useMemo } from "react";
import { createStudyService, type StudyService } from "../../core/study/study-service";
import { useAuthState } from "../auth";
import { usePlatform } from "../PlatformContext";

/**
 * The signed-in user's study service. Queued answers are flushed when it is
 * created and whenever the browser comes back online.
 */
export function useStudyService(): StudyService | null {
  const platform = usePlatform();
  const state = useAuthState();
  const userId = state.status === "signedIn" ? state.user.id : null;
  const service = useMemo(() => {
    if (!userId) return null;
    const { session, outbox } = platform.studyStorage(userId);
    return createStudyService({ api: platform.api, sessionStorage: session, outboxStorage: outbox });
  }, [platform, userId]);

  useEffect(() => {
    if (!service) return;
    const flush = () => void service.flush().catch(() => undefined);
    flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, [service]);

  return service;
}
