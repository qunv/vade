import { useEffect, useMemo } from "react";
import type { ApiClient } from "../../core/api/client";
import { ApiError } from "../../core/api/errors";
import { createGameService } from "../../core/game/game-service";
import { useAuthState } from "../auth";
import { usePlatform } from "../PlatformContext";

export function useGameService() {
  const platform = usePlatform();
  const auth = useAuthState();
  const userId = auth.status === "signedIn" ? auth.user.id : null;
  const game = useMemo(() => {
    if (!userId) return null;
    const { session, outbox } = platform.studyStorage(userId);
    const api: ApiClient = {
      request(path, init) {
        const current = platform.auth.getState();
        if (current.status !== "signedIn" || current.user.id !== userId)
          throw new ApiError({ code: "CLIENT_AUTH_REQUIRED", status: 401 });
        return platform.api.request(path, init);
      },
    };
    return createGameService(api, session, outbox);
  }, [platform, userId]);
  useEffect(() => {
    if (!game) return;
    const flush = () => void game.flush().catch(() => undefined);
    flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, [game]);
  return game;
}
