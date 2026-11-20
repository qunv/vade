import { useEffect, useRef, useState, type FormEvent } from "react";
import type { SSOProvider } from "../../core/auth/types";
import { Button } from "../components/Button";
import { Field } from "../components/Field";
import { Icon } from "../components/Icon";
import { useI18n } from "../i18n";
import { usePlatform } from "../PlatformContext";
import type { PopupActions } from "./feedback";
import styles from "./Popup.module.css";

/** Sign-in / create-account card of the signed-out popup. */
export function AuthCard({ actions }: { actions: PopupActions }) {
  const { t } = useI18n();
  const { auth } = usePlatform();
  const { busy, run, notify } = actions;
  const [signup, setSignup] = useState(false);
  const [providers, setProviders] = useState<SSOProvider[]>([]);
  const [opening, setOpening] = useState<SSOProvider | null>(null);
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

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

  function passwordInput(): HTMLInputElement | null {
    const input = formRef.current?.elements.namedItem("password");
    return input instanceof HTMLInputElement ? input : null;
  }

  function clearPassword() {
    const input = passwordInput();
    if (input) input.value = "";
  }

  function toggleMode() {
    clearPassword();
    setSignup((current) => !current);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = passwordInput()?.value ?? "";
    // The password lives only in this call: clear the field before the request starts.
    clearPassword();
    await run(async () => {
      if (signup) {
        await auth.signUp(displayName, email, password);
        setSignup(false);
        setDisplayName("");
        notify(t("auth.accountCreated"), "success");
        requestAnimationFrame(() => passwordInput()?.focus());
        return;
      }
      await auth.signIn(email, password);
      notify(t("auth.signedIn"), "success");
    });
  }

  async function startSSO(provider: SSOProvider) {
    setOpening(provider);
    try {
      await run(async () => {
        await auth.startSSO(provider);
        notify(t("auth.signedIn"), "success");
      });
    } finally {
      setOpening(null);
    }
  }

  return (
    <section className={styles.card} aria-labelledby="auth-heading">
      <div className={styles.sectionHeading}>
        {signup ? null : <span className="eyebrow">{t("auth.welcomeBack")}</span>}
        <h2 id="auth-heading">{t(signup ? "auth.createAccount" : "auth.saveWhileReading")}</h2>
        {signup ? null : <p className="muted">{t("auth.popupDescription")}</p>}
      </div>
      <form
        ref={formRef}
        className={styles.stack}
        onSubmit={(event) => void submit(event)}
        aria-labelledby="auth-heading"
      >
        {signup ? (
          <Field
            label={t("auth.displayName")}
            name="displayName"
            autoComplete="name"
            maxLength={256}
            value={displayName}
            onChange={(event) => setDisplayName(event.currentTarget.value)}
            required
            autoFocus
          />
        ) : null}
        <Field
          label={t("auth.email")}
          name="email"
          type="email"
          autoComplete="username"
          maxLength={320}
          value={email}
          onChange={(event) => setEmail(event.currentTarget.value)}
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
          required
        />
        <Button
          type="submit"
          variant="primary"
          block
          disabled={busy}
          busyLabel={busy && opening === null ? t(signup ? "auth.creatingAccount" : "auth.signingIn") : null}
        >
          {t(signup ? "auth.createAccount" : "auth.signIn")}
        </Button>
      </form>
      <div className={styles.authSwitch}>
        <span>{t(signup ? "auth.haveAccount" : "auth.newHere")}</span>
        <Button variant="text" disabled={busy} onClick={toggleMode}>
          {t(signup ? "auth.signIn" : "auth.createAccount")}
        </Button>
      </div>
      {providers.length ? (
        <div className={styles.sso}>
          <div className={styles.divider}>
            <span>{t("auth.orContinueWith")}</span>
          </div>
          {providers.map((provider) => (
            <Button
              key={provider}
              block
              disabled={busy}
              busyLabel={opening === provider ? t("common.opening") : null}
              onClick={() => void startSSO(provider)}
            >
              <Icon name={provider} />
              {t(provider === "google" ? "auth.continueGoogle" : "auth.continueApple")}
            </Button>
          ))}
        </div>
      ) : null}
    </section>
  );
}
