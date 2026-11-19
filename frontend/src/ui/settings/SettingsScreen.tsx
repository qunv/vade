import { useMutation, useQueries, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { messageKeyFor } from "../../core/api/errors";
import {
  getLearningPreferences,
  getReminderPreferences,
  updateLearningPreferences,
  updateReminderPreferences,
  type LearningPreferences,
  type ReminderPreferences,
} from "../../core/api/vade";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { useToast } from "../components/Toast";
import { useI18n } from "../i18n";
import { usePlatform } from "../PlatformContext";
import { SessionStatus } from "../screens/SessionStatus";
import { AccountSection } from "./parts/AccountSection";
import { AdvancedSection } from "./parts/AdvancedSection";
import { AppearanceSection } from "./parts/AppearanceSection";
import {
  formFromServer,
  isDirty,
  patchesFor,
  type PreferencePatches,
  type PreferencesForm,
} from "./parts/preferences-form";
import { RemindersSection } from "./parts/RemindersSection";
import { StudySection } from "./parts/StudySection";
import styles from "./Settings.module.css";

const NAV = [
  { target: "settings-account", label: "settings.account" },
  { target: "settings-appearance", label: "settings.appearance" },
  { target: "settings-learning", label: "settings.study" },
  { target: "settings-notifications", label: "settings.reminders" },
  { target: "settings-advanced", label: "settings.advanced" },
] as const;

function scrollToSection(id: string) {
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  document.getElementById(id)?.scrollIntoView?.({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
}

interface PreferencesFormProps {
  learning: LearningPreferences;
  reminder: ReminderPreferences;
}

/** Study, Reminders and Advanced share one dirty-tracked form with a save bar (as in the extension). */
function PreferencesFormView({ learning, reminder }: PreferencesFormProps) {
  const { t } = useI18n();
  const { api } = usePlatform();
  const toast = useToast();
  const queryClient = useQueryClient();
  const base = formFromServer(learning, reminder, Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [edits, setEdits] = useState<Partial<PreferencesForm>>({});
  const form: PreferencesForm = { ...base, ...edits };
  const dirty = isDirty(form, base);

  const save = useMutation({
    mutationFn: async (patches: PreferencePatches) => {
      await Promise.all([
        patches.learning ? updateLearningPreferences(api, patches.learning) : null,
        patches.reminder ? updateReminderPreferences(api, patches.reminder) : null,
      ]);
    },
    onSuccess: (_result, patches) => {
      const { learning: learningPatch, reminder: reminderPatch } = patches;
      if (learningPatch) {
        queryClient.setQueryData<LearningPreferences>(["learning-preferences"], (old) => ({
          ...old,
          ...learningPatch,
        }));
        void queryClient.invalidateQueries({ queryKey: ["learning-preferences"] });
        void queryClient.invalidateQueries({ queryKey: ["home"] });
      }
      if (reminderPatch) {
        queryClient.setQueryData<ReminderPreferences>(["reminder-preferences"], (old) => ({
          ...old,
          ...reminderPatch,
        }));
      }
      setEdits({});
      toast(t("settings.saved"), "success");
    },
    onError: (error) => toast(t(messageKeyFor(error)), "error"),
  });

  function update(patch: Partial<PreferencesForm>) {
    setEdits((current) => ({ ...current, ...patch }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const patches = patchesFor(form, base, learning);
    if (patches.learning || patches.reminder) save.mutate(patches);
  }

  const showBar = dirty || save.isError;
  const stateText = save.isPending
    ? t("settings.savingChanges")
    : save.isError
      ? t("settings.couldNotSave")
      : dirty
        ? t("settings.unsaved")
        : t("settings.allSaved");
  const stateClass = save.isPending
    ? styles.stateSaving
    : save.isError
      ? styles.stateError
      : dirty
        ? styles.stateDirty
        : "";

  return (
    <form className={styles.form} onSubmit={submit}>
      <StudySection form={form} update={update} />
      <RemindersSection form={form} update={update} />
      <AdvancedSection form={form} update={update} />
      {showBar ? (
        <div className={styles.saveBar}>
          <span className={`${styles.formState} ${stateClass}`} role="status" aria-live="polite">
            {stateText}
          </span>
          <Button
            variant="secondary"
            disabled={save.isPending}
            onClick={() => {
              setEdits({});
              save.reset();
            }}
          >
            {t("settings.cancelChanges")}
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={!dirty}
            busyLabel={save.isPending ? t("common.saving") : null}
          >
            {t("settings.saveChanges")}
          </Button>
        </div>
      ) : null}
    </form>
  );
}

/** Settings (`/settings`): account, appearance and server preferences. Ported from renderSettingsView. */
export function SettingsScreen() {
  const { t } = useI18n();
  const { api } = usePlatform();
  const [learning, reminder] = useQueries({
    queries: [
      { queryKey: ["learning-preferences"], queryFn: () => getLearningPreferences(api) },
      { queryKey: ["reminder-preferences"], queryFn: () => getReminderPreferences(api) },
    ],
  });

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1>{t("nav.settings")}</h1>
        <p className="muted">{t("settings.description")}</p>
      </header>
      <div className={styles.layout}>
        <nav className={styles.subnav} aria-label={t("settings.onThisPage")}>
          <span className={styles.subnavTitle}>{t("settings.onThisPage")}</span>
          {NAV.map(({ target, label }) => (
            <button key={target} type="button" className={styles.navLink} onClick={() => scrollToSection(target)}>
              {t(label)}
            </button>
          ))}
        </nav>
        <div className={styles.content}>
          <AccountSection />
          <AppearanceSection />
          {learning.isError || reminder.isError ? (
            <EmptyState
              role="alert"
              title={t(messageKeyFor(learning.error ?? reminder.error))}
              actions={
                <Button
                  variant="primary"
                  onClick={() => {
                    void learning.refetch();
                    void reminder.refetch();
                  }}
                >
                  {t("common.tryAgain")}
                </Button>
              }
            />
          ) : learning.data && reminder.data ? (
            <PreferencesFormView learning={learning.data} reminder={reminder.data} />
          ) : (
            <SessionStatus message={t("common.loading")} />
          )}
        </div>
      </div>
    </div>
  );
}
