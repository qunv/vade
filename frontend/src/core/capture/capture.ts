export type CaptureItemType = "WORD" | "PHRASE" | "IDIOM" | "COLLOCATION";

export interface PreferredSense {
  position: number;
  part_of_speech: string;
  definition_en: string;
}

/** Loose shape of a sense chosen by the learner; validated by `normalizePreferredSense`. */
export interface PreferredSenseInput {
  readonly position?: unknown;
  readonly part_of_speech?: unknown;
  readonly definition_en?: unknown;
}

export interface CaptureSource {
  readonly pageUrl?: string | null;
  readonly pageTitle?: string | null;
  readonly contextSentence?: string | null;
  readonly contextBefore?: string | null;
  readonly contextAfter?: string | null;
  readonly anchorData?: Record<string, unknown> | null;
}

export interface CapturePrivacySettings {
  readonly savePageUrl?: boolean;
  readonly savePageTitle?: boolean;
  readonly saveContext?: boolean;
}

export interface FilteredCaptureSource {
  readonly pageUrl: string | null;
  readonly pageTitle: string | null;
  readonly contextSentence: string | null;
  readonly contextBefore: string | null;
  readonly contextAfter: string | null;
  readonly anchorData: Record<string, unknown>;
}

export interface CapturePayloadInput extends CaptureSource {
  text: unknown;
  sourceLanguage: unknown;
  translationLanguage: unknown;
  customMeaning?: string | null;
  personalNote?: string | null;
  sourceType?: string;
  metadata?: Record<string, unknown> | null;
  preferredSense?: PreferredSenseInput | null;
  itemType?: string | null;
  installationId?: string | null;
  clientCaptureId?: string;
  capturedAt?: string;
}

export interface CapturePayload {
  client_capture_id: string;
  installation_id: string | undefined;
  source_language: string;
  translation_language: string;
  item_type: CaptureItemType;
  text: string;
  custom_meaning: string | null;
  personal_note: string | null;
  source_type: string;
  page_url: string | null;
  page_title: string | null;
  context_sentence: string | null;
  context_before: string | null;
  context_after: string | null;
  anchor_data: Record<string, unknown>;
  metadata: Record<string, unknown>;
  captured_at: string;
}

const ITEM_TYPES: readonly CaptureItemType[] = ["WORD", "PHRASE", "IDIOM", "COLLOCATION"];

export function normalizeSelectedText(value: unknown): string {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

export function inferItemType(text: unknown): CaptureItemType {
  return normalizeSelectedText(text).includes(" ") ? "PHRASE" : "WORD";
}

export function applyCapturePrivacy(
  source: CaptureSource = {},
  settings: CapturePrivacySettings = {},
): CaptureSource & FilteredCaptureSource {
  const savePageUrl = settings.savePageUrl !== false;
  const savePageTitle = settings.savePageTitle !== false;
  const saveContext = settings.saveContext !== false;
  return {
    ...source,
    pageUrl: savePageUrl ? (source.pageUrl ?? null) : null,
    pageTitle: savePageTitle ? (source.pageTitle ?? null) : null,
    contextSentence: saveContext ? (source.contextSentence ?? null) : null,
    contextBefore: saveContext ? (source.contextBefore ?? null) : null,
    contextAfter: saveContext ? (source.contextAfter ?? null) : null,
    anchorData: saveContext ? source.anchorData || {} : {},
  };
}

export function buildCapturePayload({
  text,
  sourceLanguage,
  translationLanguage,
  customMeaning = null,
  personalNote = null,
  sourceType = "MANUAL",
  pageUrl = null,
  pageTitle = null,
  contextSentence = null,
  contextBefore = null,
  contextAfter = null,
  anchorData = {},
  metadata = {},
  preferredSense = null,
  itemType = null,
  installationId = null,
  clientCaptureId = crypto.randomUUID(),
  capturedAt = new Date().toISOString(),
}: CapturePayloadInput): CapturePayload {
  const displayText = normalizeSelectedText(text);
  if (!displayText) {
    throw new Error("Vocabulary text is required");
  }
  const captureMetadata: Record<string, unknown> = { ...(metadata || {}) };
  const normalizedPreferredSense = normalizePreferredSense(preferredSense);
  if (normalizedPreferredSense) captureMetadata.preferred_sense = normalizedPreferredSense;
  return {
    client_capture_id: clientCaptureId,
    installation_id: installationId || undefined,
    source_language: String(sourceLanguage || "")
      .trim()
      .toLowerCase(),
    translation_language: String(translationLanguage || "")
      .trim()
      .toLowerCase(),
    item_type: normalizeItemType(itemType, displayText),
    text: displayText,
    custom_meaning: emptyToNull(customMeaning),
    personal_note: emptyToNull(personalNote),
    source_type: sourceType,
    page_url: emptyToNull(pageUrl),
    page_title: emptyToNull(pageTitle),
    context_sentence: emptyToNull(contextSentence),
    context_before: emptyToNull(contextBefore),
    context_after: emptyToNull(contextAfter),
    anchor_data: anchorData || {},
    metadata: captureMetadata,
    captured_at: capturedAt,
  };
}

export function normalizeItemType(value: unknown, text: unknown = ""): CaptureItemType {
  const normalized = String(value || "")
    .trim()
    .toUpperCase();
  return ITEM_TYPES.find((type) => type === normalized) ?? inferItemType(text);
}

export function normalizePreferredSense(value?: PreferredSenseInput | null): PreferredSense | null {
  if (!value || !Number.isInteger(Number(value.position)) || Number(value.position) < 1 || Number(value.position) > 20)
    return null;
  return {
    position: Number(value.position),
    part_of_speech: String(value.part_of_speech || "")
      .trim()
      .slice(0, 80),
    definition_en: String(value.definition_en || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 4096),
  };
}

function emptyToNull(value: unknown): string | null {
  if (value == null) return null;
  const normalized = String(value).trim();
  return normalized === "" ? null : normalized;
}
