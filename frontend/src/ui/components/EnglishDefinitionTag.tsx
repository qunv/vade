import { useI18n } from "../i18n";
import styles from "./EnglishDefinitionTag.module.css";

// A term the offline lexicon does not know keeps dictionaryapi's English
// definition, untranslated, under this source name (Vade has no machine
// translation).
export const ENGLISH_DEFINITION_SOURCE = "dictionaryapi_en";

export function isEnglishDefinition(source: string | null | undefined): boolean {
  return source === ENGLISH_DEFINITION_SOURCE;
}

/** Labels a meaning that is an untranslated English definition. */
export function EnglishDefinitionTag({ source }: { source: string | null | undefined }) {
  const { t } = useI18n();
  if (!isEnglishDefinition(source)) return null;
  return <span className={styles.tag}>{t("word.englishDefinition")}</span>;
}
