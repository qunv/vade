import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { changePassword, createPassword, getPasswordStatus } from "../../../core/api/account";
import { messageKeyFor } from "../../../core/api/errors";
import type { SSOProvider } from "../../../core/auth/types";
import { useAuthState } from "../../auth";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { Field } from "../../components/Field";
import { Icon } from "../../components/Icon";
import { useToast } from "../../components/Toast";
import { useI18n } from "../../i18n";
import { usePlatform } from "../../PlatformContext";
import styles from "../Settings.module.css";

type FormState = { tone: "idle" | "saving" | "saved" | "error"; message: string };
const IDLE: FormState = { tone: "idle", message: "" };
const STATE_CLASS = { idle: "", saving: styles.stateSaving, saved: styles.stateSaved, error: styles.stateError };

const PASSWORD_LIMITS = { minLength: 6, maxLength: 72, required: true } as const;

function StateLine({ state }: { state: FormState }) {
  return (
    <span className={`${styles.formState} ${STATE_CLASS[state.tone]}`} role="status" aria-live="polite">
      {state.message}
    </span>
  );
}

function PasswordSetupForm({ onCreated }: { onCreated: () => void }) {
  const { t } = useI18n();
  const { api, auth } = usePlatform();
  const [proof, setProof] = useState(() => auth.passwordSetup?.takeProof() ?? null);
  const providers = useQuery({
    queryKey: ["sso-providers"],
    queryFn: () => auth.ssoProviders(),
    enabled: proof === null && Boolean(auth.passwordSetup),
    retry: false,
  });
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [state, setState] = useState<FormState>(IDLE);
  const busy = state.tone === "saving";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!proof) return;
    if (password !== confirmation) {
      setState({ tone: "error", message: t("settings.passwordMismatch") });
      return;
    }
    setState({ tone: "saving", message: t("settings.creatingPassword") });
    try {
      await createPassword(api, password, proof);
      setPassword("");
      setConfirmation("");
      onCreated();
    } catch (error) {
      setPassword("");
      setConfirmation("");
      setProof(null);
      setState({ tone: "error", message: t(messageKeyFor(error)) });
    }
  }

  async function verify(provider: SSOProvider) {
    setState({ tone: "saving", message: "" });
    try {
      await auth.passwordSetup?.start(provider);
    } catch (error) {
      setState({ tone: "error", message: t(messageKeyFor(error)) });
    }
  }

  if (!proof) {
    return (
      <div className={styles.passwordForm}>
        <p className="muted">{t("settings.verifyPasswordSetup")}</p>
        <div className={styles.passwordActions}>
          <StateLine state={state} />
          {(["google", "apple"] as const)
            .filter((provider) => providers.data?.[provider])
            .map((provider) => (
              <Button key={provider} disabled={busy} onClick={() => void verify(provider)}>
                {t(provider === "google" ? "auth.continueGoogle" : "auth.continueApple")}
              </Button>
            ))}
        </div>
      </div>
    );
  }

  return (
    <form className={styles.passwordForm} onSubmit={(event) => void submit(event)}>
      <div className={`${styles.fields} ${styles.passwordFields}`}>
        <Field
          {...PASSWORD_LIMITS}
          label={t("settings.newPassword")}
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.currentTarget.value)}
        />
        <Field
          {...PASSWORD_LIMITS}
          label={t("settings.confirmPassword")}
          type="password"
          autoComplete="new-password"
          value={confirmation}
          onChange={(event) => setConfirmation(event.currentTarget.value)}
        />
      </div>
      <p className={`muted ${styles.passwordHelp}`}>{t("settings.passwordRequirement")}</p>
      <div className={styles.passwordActions}>
        <StateLine state={state} />
        <Button type="submit" variant="primary" busyLabel={busy ? t("settings.creatingPassword") : null}>
          {t("settings.createPassword")}
        </Button>
      </div>
    </form>
  );
}

function PasswordChangeForm() {
  const { t } = useI18n();
  const { api } = usePlatform();
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [state, setState] = useState<FormState>(IDLE);
  const busy = state.tone === "saving";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirmation) {
      setState({ tone: "error", message: t("settings.passwordMismatch") });
      return;
    }
    setState({ tone: "saving", message: t("settings.changingPassword") });
    try {
      await changePassword(api, current, password);
      setState({ tone: "saved", message: t("settings.passwordChanged") });
      toast(t("settings.passwordChanged"), "success");
    } catch (error) {
      setState({ tone: "error", message: t(messageKeyFor(error)) });
    } finally {
      setCurrent("");
      setPassword("");
      setConfirmation("");
    }
  }

  return (
    <form className={styles.passwordForm} onSubmit={(event) => void submit(event)}>
      <p className={styles.inlineCopy}>
        <Icon name="check" size="sm" />
        <span>{t("settings.passwordEnabledCopy")}</span>
      </p>
      <div className={`${styles.fields} ${styles.passwordFields}`}>
        <Field
          {...PASSWORD_LIMITS}
          label={t("settings.currentPassword")}
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(event) => setCurrent(event.currentTarget.value)}
        />
        <Field
          {...PASSWORD_LIMITS}
          label={t("settings.newPassword")}
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.currentTarget.value)}
        />
        <Field
          {...PASSWORD_LIMITS}
          label={t("settings.confirmPassword")}
          type="password"
          autoComplete="new-password"
          value={confirmation}
          onChange={(event) => setConfirmation(event.currentTarget.value)}
        />
      </div>
      <p className={`muted ${styles.passwordHelp}`}>{t("settings.passwordChangeCopy")}</p>
      <div className={styles.passwordActions}>
        <StateLine state={state} />
        <Button type="submit" busyLabel={busy ? t("settings.changingPassword") : null}>
          {t("settings.changePassword")}
        </Button>
      </div>
    </form>
  );
}

/** Account identity, sign-in & security (password) and sign-out. */
export function AccountSection() {
  const { t } = useI18n();
  const { api, auth } = usePlatform();
  const authState = useAuthState();
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [signingOut, setSigningOut] = useState(false);
  const status = useQuery({ queryKey: ["password-status"], queryFn: () => getPasswordStatus(api), retry: false });

  const hasPassword = status.data?.hasPassword;
  const known = status.data !== undefined;
  const ssoOnly = known && hasPassword === false;
  const badge = !known
    ? { tone: styles.statusUnavailable, label: t("settings.passwordStatusUnavailable") }
    : hasPassword
      ? { tone: styles.statusEnabled, label: t("settings.passwordEnabled") }
      : { tone: styles.statusSso, label: t("settings.ssoOnly") };

  async function signOut() {
    setSigningOut(true);
    await auth.signOut();
    toast(t("web.signedOutNotice"));
    void navigate("/signin", { replace: true });
  }

  return (
    <Card id="settings-account" className={styles.section} tabIndex={-1} aria-labelledby="settings-account-title">
      {authState.status === "signedIn" ? (
        <div className={styles.identity}>
          <div>
            <strong>{authState.user.displayName || authState.user.email}</strong>
            <span className="muted">{authState.user.email}</span>
          </div>
          <Button busyLabel={signingOut ? t("common.saving") : null} onClick={() => void signOut()}>
            <Icon name="logout" size="sm" />
            {t("auth.signOut")}
          </Button>
        </div>
      ) : null}
      <div className={styles.accountHead}>
        <div>
          <span className="eyebrow">{t("settings.account")}</span>
          <h2 id="settings-account-title">{t("settings.signInSecurity")}</h2>
          <p className="muted">{ssoOnly ? t("settings.ssoPasswordCopy") : t("settings.passwordSecurityCopy")}</p>
        </div>
        <span className={`${styles.status} ${badge.tone}`}>{badge.label}</span>
      </div>
      {!known ? (
        status.isPending ? null : (
          <p className={styles.note}>
            <Icon name="info" size="sm" />
            <span>{t("settings.passwordStatusUnavailableCopy")}</span>
          </p>
        )
      ) : ssoOnly ? (
        <PasswordSetupForm
          onCreated={() => {
            queryClient.setQueryData(["password-status"], { hasPassword: true });
            toast(t("settings.passwordCreated"), "success");
          }}
        />
      ) : (
        <PasswordChangeForm />
      )}
    </Card>
  );
}
