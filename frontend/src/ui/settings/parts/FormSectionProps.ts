import type { PreferencesForm } from "./preferences-form";

export interface FormSectionProps {
  form: PreferencesForm;
  update: (patch: Partial<PreferencesForm>) => void;
}
