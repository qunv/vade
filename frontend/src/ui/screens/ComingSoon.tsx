import { Icon } from "../components/Icon";
import { EmptyState } from "../components/EmptyState";
import { useI18n } from "../i18n";

/** Placeholder for sections that move to the web app in P3. */
export function ComingSoon({ titleKey }: { titleKey: string }) {
  const { t } = useI18n();
  return (
    <>
      <h1>{t(titleKey)}</h1>
      <EmptyState icon={<Icon name="info" size="lg" />} title={t("web.comingSoon.title")}>
        {t("web.comingSoon.copy")}
      </EmptyState>
    </>
  );
}
