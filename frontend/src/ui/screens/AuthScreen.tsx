import { useEffect, useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router";
import { messageKeyFor } from "../../core/api/errors";
import type { SSOProvider } from "../../core/auth/types";
import { safeNextPath } from "../../core/navigation/next-path";
import brandMarkUrl from "../assets/brand-mark.svg";
import { useAuthState } from "../auth";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Field } from "../components/Field";
import { Icon } from "../components/Icon";
import { useToast } from "../components/Toast";
import { useI18n } from "../i18n";
import { usePlatform } from "../PlatformContext";
import { SessionStatus } from "./SessionStatus";
import styles from "./AuthScreen.module.css";

export const SSO_NEXT_KEY = "vade.sso.next";

/** Sign-in and account creation (`/signin`, `/signup`), ported from the extension's app view. */
export function AuthScreen({ mode }: { mode: "signin" | "signup" }) {
  const { t } = useI18n();
  const { auth } = usePlatform();
  const state = useAuthState();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const next = safeNextPath(params.get("next"));
  const prefilledEmail = (location.state as { email?: string } | null)?.email ?? "";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [providers, setProviders] = useState<SSOProvider[]>([]);
  const signup = mode === "signup";

  useEffect(() => {
    let active = true;
    auth
      .ssoProviders()
      .then((enabled) => {
        if (active) setProviders((["google", "apple"] as const).filter((provider) => enabled[provider]));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [auth]);

  if (state.status === "loading") return <SessionStatus />;
  if (state.status === "signedIn") return <Navigate to={next} replace />;

  const switchTo = `${signup ? "/signin" : "/signup"}${params.toString() ? `?${params.toString()}` : ""}`;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get("email") ?? "");
    const password = String(data.get("password") ?? "");
    setBusy(true);
    setError(null);
    try {
      if (signup) {
        await auth.signUp(String(data.get("displayName") ?? ""), email, password);
        toast(t("auth.accountCreated"), "success");
        void navigate(`/signin${params.toString() ? `?${params.toString()}` : ""}`, { state: { email } });
      } else {
        await auth.signIn(email, password);
        toast(t("auth.signedIn"), "success");
        void navigate(next, { replace: true });
      }
    } catch (caught) {
      setError(t(messageKeyFor(caught)));
    } finally {
      const passwordInput = form.elements.namedItem("password");
      if (passwordInput instanceof HTMLInputElement) passwordInput.value = "";
      setBusy(false);
    }
  }

  async function startSSO(provider: SSOProvider) {
    setError(null);
    try {
      sessionStorage.setItem(SSO_NEXT_KEY, next);
    } catch {
      // Without storage the callback falls back to /home.
    }
    try {
      await auth.startSSO(provider);
    } catch (caught) {
      setError(t(messageKeyFor(caught)));
    }
  }

  return (
    <div className={styles.page}>
      <Card className={styles.card} aria-labelledby="auth-heading">
        <div className={styles.brand}>
          <img src={brandMarkUrl} width={32} height={32} alt="" />
          <span>Vade</span>
        </div>
        <span className="eyebrow">{t(signup ? "auth.getStarted" : "auth.welcomeBack")}</span>
        <h1 id="auth-heading">{t(signup ? "auth.createAccount" : "auth.continueLearning")}</h1>
        <p className="muted">{t(signup ? "auth.signupDescription" : "auth.continueDescription")}</p>
        <form className={styles.form} onSubmit={(event) => void onSubmit(event)} aria-labelledby="auth-heading">
          {error ? (
            <p className={styles.alert} role="alert">
              {error}
            </p>
          ) : null}
          {signup ? (
            <Field label={t("auth.displayName")} name="displayName" autoComplete="name" maxLength={256} required />
          ) : null}
          <Field
            key={`email-${mode}`}
            label={t("auth.email")}
            name="email"
            type="email"
            autoComplete="username"
            maxLength={320}
            defaultValue={prefilledEmail}
            required
          />
          <Field
            label={t("auth.password")}
            name="password"
            type="password"
            autoComplete={signup ? "new-password" : "current-password"}
            maxLength={72}
            minLength={signup ? 6 : undefined}
            hint={signup ? t("auth.passwordHint") : undefined}
            autoFocus={Boolean(prefilledEmail)}
            required
          />
          <Button
            type="submit"
            variant="primary"
            block
            busyLabel={busy ? t(signup ? "auth.creatingAccount" : "auth.signingIn") : null}
          >
            {t(signup ? "auth.createAccount" : "auth.signIn")}
          </Button>
        </form>
        <div className={styles.switch}>
          <span>{t(signup ? "auth.haveAccount" : "auth.newHere")}</span>
          <Button variant="text" disabled={busy} onClick={() => void navigate(switchTo)}>
            {t(signup ? "auth.signIn" : "auth.createAccount")}
          </Button>
        </div>
        {providers.length ? (
          <div className={styles.sso}>
            <div className={styles.divider}>
              <span>{t("auth.orContinueWith")}</span>
            </div>
            {providers.map((provider) => (
              <Button key={provider} block disabled={busy} onClick={() => void startSSO(provider)}>
                <Icon name={provider} />
                {t(provider === "google" ? "auth.continueGoogle" : "auth.continueApple")}
              </Button>
            ))}
          </div>
        ) : null}
      </Card>
    </div>
  );
}
