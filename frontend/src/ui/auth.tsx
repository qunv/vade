import { useEffect, useSyncExternalStore } from "react";
import type { AuthState } from "../core/auth/types";
import { usePlatform } from "./PlatformContext";

export function useAuthState(): AuthState {
  const { auth } = usePlatform();
  return useSyncExternalStore(auth.subscribe, auth.getState, auth.getState);
}

/** Restores the session once on startup (the refresh cookie decides). */
export function AuthBootstrap() {
  const { auth } = usePlatform();
  useEffect(() => {
    if (auth.getState().status === "loading") void auth.restore();
  }, [auth]);
  return null;
}
