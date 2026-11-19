import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { useAuthState } from "../auth";
import { SessionStatus, SessionUnavailable } from "./SessionStatus";

/** Gate for signed-in routes; unauthenticated visitors go to /signin and come back afterwards. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const state = useAuthState();
  const location = useLocation();
  if (state.status === "loading") return <SessionStatus />;
  if (state.status === "unavailable") return <SessionUnavailable />;
  if (state.status === "signedOut") {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/signin?next=${next}`} replace />;
  }
  return children;
}
