import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { messageKeyFor } from "../../core/api/errors";
import { safeNextPath } from "../../core/navigation/next-path";
import { useAuthState } from "../auth";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { useI18n } from "../i18n";
import { usePlatform } from "../PlatformContext";
import { SSO_NEXT_KEY } from "./AuthScreen";
import styles from "./Screen.module.css";

interface FragmentParams {
  code: string;
  error: string;
  next: string;
  passwordSetup: boolean;
}

function ssoErrorKey(error: string): string {
  switch (error) {
    case "authorization_cancelled":
      return "errors.ssoCancelled";
    case "account_link_failed":
      return "errors.ssoAccountLink";
    default:
      return "errors.ssoAuthentication";
  }
}

/**
 * Reads the one-time code from the URL fragment and removes it from the address
 * bar before anything else runs, so it never lands in history or bookmarks.
 */
function takeFragment(): FragmentParams {
  const params = new URLSearchParams(window.location.hash.slice(1));
  if (window.location.hash) {
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  }
  return {
    code: params.get("code") ?? "",
    error: params.get("error") ?? "",
    next: params.get("next") ?? "",
    passwordSetup: params.get("password_setup") === "1",
  };
}

function takeSSONext(): string {
  try {
    const next = sessionStorage.getItem(SSO_NEXT_KEY) ?? "";
    sessionStorage.removeItem(SSO_NEXT_KEY);
    return next;
  } catch {
    return "";
  }
}

/**
 * Handles `/auth/handoff` (extension → web, WEB_APP_PLAN.md §3.4) and
 * `/auth/sso/callback`. An existing web session wins over the handoff code.
 */
export function CodeExchangeScreen({ kind }: { kind: "handoff" | "sso" }) {
  const { t } = useI18n();
  const { auth } = usePlatform();
  const state = useAuthState();
  const navigate = useNavigate();
  const [fragment] = useState(takeFragment);
  const [next] = useState(() => safeNextPath(kind === "sso" ? takeSSONext() : fragment.next));
  // A missing code or provider error is known up front; exchange failures arrive later.
  const immediateFailure = fragment.error
    ? kind === "sso"
      ? ssoErrorKey(fragment.error)
      : "web.handoff.failed"
    : !fragment.code
      ? kind === "sso"
        ? "errors.ssoInvalidCode"
        : "web.handoff.failed"
      : null;
  const [exchangeFailure, setExchangeFailure] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (state.status === "loading" || started.current) return;
    if (state.status === "signedIn" && kind === "handoff") {
      started.current = true;
      void navigate(next, { replace: true });
      return;
    }
    if (immediateFailure) return;
    started.current = true;
    if (kind === "sso" && fragment.passwordSetup) {
      Promise.resolve()
        .then(() => {
          if (!auth.passwordSetup) throw new Error("Password setup unavailable");
          auth.passwordSetup.finish(fragment.code);
          return navigate("/settings", { replace: true });
        })
        .catch((error: unknown) => setExchangeFailure(messageKeyFor(error)));
      return;
    }
    const exchange = kind === "sso" ? auth.exchangeSSOCode(fragment.code) : auth.exchangeHandoffCode(fragment.code);
    exchange
      .then(() => navigate(next, { replace: true }))
      .catch((error: unknown) => setExchangeFailure(messageKeyFor(error)));
  }, [state.status, kind, fragment.code, fragment.passwordSetup, immediateFailure, next, auth, navigate]);

  // An existing web session makes a stale handoff link harmless: just continue.
  const failureKey = state.status === "signedIn" && kind === "handoff" ? null : (exchangeFailure ?? immediateFailure);
  const failure = state.status === "loading" || !failureKey ? null : t(failureKey);

  if (failure) {
    return (
      <div className={styles.center}>
        <EmptyState
          role="alert"
          title={failure}
          actions={
            <Button
              variant="primary"
              onClick={() => void navigate(`/signin?next=${encodeURIComponent(next)}`, { replace: true })}
            >
              {t("auth.signIn")}
            </Button>
          }
        />
      </div>
    );
  }
  return (
    <div className={styles.center}>
      <EmptyState role="status" title={t(kind === "sso" ? "web.sso.working" : "web.handoff.title")} />
    </div>
  );
}
