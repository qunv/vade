import { MENU_CAPTURE_SELECTION, STORAGE } from "./lib/constants.js";
import { applyCapturePrivacy, buildCapturePayload, inferItemType, normalizeSelectedText } from "./lib/capture.js";
import { prepareReadingExpressionCapture, readingCaptureProvenance } from "./lib/reading-capture.js";
import {
  ApiError,
  authStatus,
  changePassword,
  createPassword,
  getDueReviews,
  getHome,
  getLearningPreferences,
  getNextDue,
  getProgressOverview,
  getPracticeMistakes,
  getPasswordStatus,
  getReminderPreferences,
  getReviewPreviews,
  getSSOProviders,
  getStudyQueue,
  getTodaysReading,
  getVocabulary,
  getVocabularyDetail,
  getVocabularyTopic,
  getVocabularyTopics,
  localizeAPIError,
  previewVocabularySenses,
  registerClient,
  retryVocabularyEnrichment,
  recordPracticeEvent,
  saveVocabularyTopicEntries,
  searchLibrary,
  selectVocabularyMeanings,
  sendCapture,
  sendReview,
  signIn,
  signUp,
  signInWithSSO,
  signOut,
  updateLearningPreferences,
  updateReminderPreferences,
  updateVocabulary
} from "./lib/api.js";
import { enqueueCapture, flushCaptureOutbox, getOutboxStatus } from "./lib/outbox.js";
import { enqueueReview, flushReviewOutbox, getReviewOutboxStatus } from "./lib/review-outbox.js";
import {
  buildReviewSubmission,
  notificationOptions,
  REVIEW_ALARM,
  REVIEW_NOTIFICATION,
  REVIEW_SAFETY_ALARM,
  REVIEW_SAFETY_PERIOD_MINUTES,
  selectReviewAlarmTime
} from "./lib/review.js";
import { loadSettings, saveSettings } from "./lib/settings.js";
import { createI18n } from "./lib/i18n.js";
import { createStudySessionController } from "./lib/study-session.js";
import {
  buildSmartCaptureCopy,
  buildSmartIndex,
  buildSmartSensePreview,
  findSmartIndexItem,
  normalizeSmartTerm,
  SMART_CAPTURE_HTTPS_PATTERN,
  SMART_CAPTURE_LOCAL_MATCHES,
  SMART_CAPTURE_SCRIPT_ID
} from "./lib/smart-capture.js";

const studySessions = createStudySessionController({
  storage: chrome.storage.session,
  authStatus,
  getStudyQueue
});

void restrictStorageAccess();

chrome.runtime.onInstalled.addListener(async () => {
  await restrictStorageAccess();
  await syncContextMenu();
  await ensureSafetyAlarm();
  await syncSmartCaptureRegistration();
  await synchronizeReviews();
});

chrome.runtime.onStartup.addListener(() => {
  void restrictStorageAccess();
  void syncContextMenu();
  void flushAllOutboxes();
  void ensureSafetyAlarm();
  void syncSmartCaptureRegistration();
  void synchronizeReviews();
});

chrome.tabs.onActivated.addListener(({ tabId }) => {
  void injectSmartCaptureIntoTabIfEnabled(tabId);
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU_CAPTURE_SELECTION || !info.selectionText) return;
  void captureFromSelection(info, tab);
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === REVIEW_ALARM || alarm.name === REVIEW_SAFETY_ALARM) {
    void synchronizeReviews();
  }
});

chrome.notifications.onClicked.addListener((notificationId) => {
  if (notificationId !== REVIEW_NOTIFICATION) return;
  void openNotificationReview().catch(() => openReviewPage());
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  handleMessage(message)
    .then((data) => sendResponse({ ok: true, data }))
    .catch(async (error) => {
      let message = String(error?.message || error);
      if (error instanceof ApiError) {
        const settings = await loadSettings().catch(() => ({}));
        message = localizeAPIError({ error_code: error.code }, error.status, runtimeI18n(settings)).message;
      }
      sendResponse({ ok: false, error: message });
    });
  return true;
});

async function handleMessage(message) {
  switch (message?.type) {
    case "auth.signup":
      return signUp(message.displayName, message.email, message.password);
    case "auth.signin":
      return finishAuthentication(await signIn(message.email, message.password));
    case "auth.sso.providers":
      return getSSOProviders();
    case "auth.sso.signin":
      return finishAuthentication(await signInWithSSO(message.provider));
    case "auth.signout":
      await signOut();
      await chrome.storage.local.remove(STORAGE.SMART_INDEX);
      await chrome.storage.session.remove([STORAGE.ACTIVE_REVIEW_CARD, STORAGE.NOTIFICATION_REVIEW_CARD, STORAGE.ACTIVE_STUDY_SESSION, STORAGE.LAST_STUDY_SUMMARY]);
      await chrome.alarms.clear(REVIEW_ALARM);
      await chrome.notifications.clear(REVIEW_NOTIFICATION);
      return {};
    case "auth.status":
      return authStatus();
    case "auth.password.status":
      return getPasswordStatus();
    case "auth.password.create":
      return createPassword(message.password);
    case "auth.password.change":
      return changePassword(message.currentPassword, message.newPassword);
    case "settings.get":
      return loadSettings();
    case "settings.save": {
      const settings = await saveSettings(message.settings || {});
      await Promise.all([syncSmartCaptureRegistration(settings), syncContextMenu(settings)]);
      return settings;
    }
    case "smart.lookup":
      return smartLookup(message.text);
    case "smart.preview":
      return previewSmartCapture(message.preview || {});
    case "smart.capture":
      return queueSmartCapture(message.capture || {});
    case "smart.open":
      return openSmartCaptureTarget(message.id);
    case "smart.registration.sync":
      return syncSmartCaptureRegistration();
    case "capture.manual":
      return queueManualCapture(message.capture || {});
    case "capture.senses.preview":
      return previewManualCaptureSenses(message.capture || {});
    case "capture.status":
      return getOutboxStatus();
    case "vocabulary.list":
      return getVocabulary(message.limit || 100);
    case "library.search":
      return searchLibrary(message.query || {});
    case "topics.list":
      return getVocabularyTopics();
    case "topics.detail":
      return getVocabularyTopic(message.slug);
    case "topics.save":
      return saveVocabularyTopicEntries(message.slug, message.entryIds || []);
    case "vocabulary.detail":
      return getVocabularyDetail(message.id);
    case "vocabulary.update":
      return updateVocabulary(message.id, message.patch || {});
    case "vocabulary.enrich":
      return retryVocabularyEnrichment(message.id);
    case "vocabulary.meanings.select":
      return selectVocabularyMeanings(message.id, message.meanings || []);
    case "home.get":
      return getHome();
    case "progress.overview":
      return getProgressOverview();
    case "practice.event.record":
      return recordPracticeEvent(message.event || {});
    case "practice.mistakes":
      return getPracticeMistakes(message.query || {});
    case "reading.today":
      return getTodaysReading();
    case "reading.capture":
      return queueReadingCaptures(message.article || {}, message.expressions || []);
    case "reminder.preferences.get":
      return getReminderPreferences();
    case "reminder.preferences.save":
      return updateReminderPreferences(message.patch || {});
    case "study.queue":
      return getStudyQueue(message.limit || 20);
    case "learning.preferences.get":
      return getLearningPreferences();
    case "learning.preferences.save":
      return updateLearningPreferences(message.patch || {});
    case "outbox.status":
      return getCombinedOutboxStatus();
    case "outbox.flush":
      return flushAllOutboxes();
    case "review.current":
      return studySessions.current();
    case "review.session.status":
      return studySessions.status();
    case "review.session.peek":
      return studySessions.peek();
    case "review.session.startDue":
      return startDueStudySession();
    case "review.session.summary":
      return studySessions.summary();
    case "review.session.reset":
      return studySessions.reset();
    case "review.notification.open":
      return openNotificationReview();
    case "review.previews":
      return getReviewPreviews(message.cardId);
    case "review.answer":
      return answerReview(message.rating, message.durationMs, message.responseData || {});
    case "review.sync":
      return synchronizeReviews();
    case "review.status":
      return getReviewOutboxStatus();
    default:
      throw new Error("Unsupported extension message");
  }
}

async function finishAuthentication(user) {
  let clientRegistered = true;
  try {
    await registerClient();
  } catch {
    clientRegistered = false;
  }
  await flushAllOutboxes();
  await refreshSmartIndex().catch(() => {});
  await synchronizeReviews();
  return { user, clientRegistered };
}

async function previewManualCaptureSenses(input) {
  const settings = await loadSettings();
  const text = normalizeSelectedText(input.text);
  if (!text) return { meanings: [] };
  return previewVocabularySenses({
    text,
    source_language: input.sourceLanguage || settings.sourceLanguage,
    translation_language: input.translationLanguage || settings.translationLanguage,
    item_type: inferItemType(text),
    context_sentence: input.contextSentence || null
  });
}

async function queueReadingCaptures(article, expressions) {
  const [status, settings, installation] = await Promise.all([
    authStatus(),
    loadSettings(),
    chrome.storage.local.get(STORAGE.INSTALLATION_ID)
  ]);
  if (!status.authenticated) throw new Error(runtimeI18n(settings).t("smart.signInRequired"));
  const selected = Array.isArray(expressions) ? expressions.slice(0, 10) : [];
  if (!selected.length) return { requested: 0, sent: 0, pending: 0, failed: 0 };
  const analysisContext = String(article?.summary || "").trim() || null;
  const retained = applyCapturePrivacy(readingCaptureProvenance(article), settings);
  let requested = 0;
  for (const expression of selected) {
    const prepared = await prepareReadingExpressionCapture(expression, {
      sourceLanguage: settings.sourceLanguage,
      translationLanguage: settings.translationLanguage,
      contextSentence: analysisContext,
      previewVocabularySenses
    });
    if (!prepared) continue;
    const payload = buildCapturePayload({
      text: prepared.text,
      sourceLanguage: settings.sourceLanguage,
      translationLanguage: settings.translationLanguage,
      sourceType: "WEB",
      itemType: prepared.itemType,
      installationId: installation[STORAGE.INSTALLATION_ID] || null,
      pageUrl: retained.pageUrl,
      pageTitle: retained.pageTitle,
      contextSentence: retained.contextSentence,
      contextBefore: retained.contextBefore,
      contextAfter: retained.contextAfter,
      anchorData: retained.anchorData,
      preferredSense: prepared.preferredSense,
      metadata: {
        extension_version: chrome.runtime.getManifest().version,
        capture_surface: "todays_reading",
        origin: "TODAYS_READING",
        reading_article_id: String(article.id || "").slice(0, 128),
        reading_source_id: String(article.source_id || "").slice(0, 64),
        reading_source_article_id: String(article.source_article_id || "").slice(0, 256),
        reading_event_id: String(article.event_id || "").slice(0, 64),
        reading_topic_ids: (Array.isArray(article.topic_ids) ? article.topic_ids : []).slice(0, 8).map((value) => String(value || "").slice(0, 64)).filter(Boolean),
        reading_topic_label: String(article.topic_label || article.topic || "").slice(0, 120),
        reading_publisher: String(article.publisher || "").slice(0, 120),
        reading_topic: String(article.topic || "").slice(0, 120),
        reading_english_score: Number(article.english_score || 0),
        reading_news_score: Number(article.news_score || 0),
        reading_lexical_preview: prepared.enrichmentReady ? "READY" : "DEFERRED"
      }
    });
    await enqueueCapture(payload);
    requested++;
  }
  await updateOutboxBadge();
  const result = await flushAllOutboxes();
  return { requested, ...result.capture };
}

async function queueManualCapture(input) {
  const settings = await loadSettings();
  const state = await chrome.storage.local.get(STORAGE.INSTALLATION_ID);
  const payload = buildCapturePayload({
    ...input,
    sourceLanguage: input.sourceLanguage || settings.sourceLanguage,
    translationLanguage: input.translationLanguage || settings.translationLanguage,
    sourceType: "MANUAL",
    installationId: state[STORAGE.INSTALLATION_ID] || null,
    preferredSense: input.preferredSense || null,
    metadata: { extension_version: chrome.runtime.getManifest().version }
  });
  await enqueueCapture(payload);
  await updateOutboxBadge();
  const result = await flushAllOutboxes();
  return result.capture;
}

async function captureFromSelection(info, tab) {
  const settings = await loadSettings();
  const state = await chrome.storage.local.get(STORAGE.INSTALLATION_ID);
  let page = {
    pageUrl: tab?.url || null,
    pageTitle: tab?.title || null,
    contextSentence: null,
    anchorData: { frame_id: info.frameId ?? 0 }
  };

  if (settings.saveContext !== false && tab?.id && isScriptableURL(tab.url)) {
    try {
      const [result] = await chrome.scripting.executeScript({
        target: { tabId: tab.id, frameIds: info.frameId != null ? [info.frameId] : undefined },
        func: extractSelectionContext
      });
      if (result?.result) page = { ...page, ...result.result };
    } catch {
      // selectionText + tab metadata are still sufficient for capture.
    }
  }

  const retained = applyCapturePrivacy(page, settings);
  const payload = buildCapturePayload({
    text: info.selectionText,
    sourceLanguage: settings.sourceLanguage,
    translationLanguage: settings.translationLanguage,
    sourceType: "WEB",
    installationId: state[STORAGE.INSTALLATION_ID] || null,
    pageUrl: retained.pageUrl,
    pageTitle: retained.pageTitle,
    contextSentence: retained.contextSentence,
    contextBefore: retained.contextBefore,
    contextAfter: retained.contextAfter,
    anchorData: retained.anchorData,
    metadata: { extension_version: chrome.runtime.getManifest().version }
  });
  await enqueueCapture(payload);
  await updateOutboxBadge();
  await flushAllOutboxes();
}

async function smartLookup(text) {
  const [status, settings, stored] = await Promise.all([
    authStatus(),
    loadSettings(),
    chrome.storage.local.get(STORAGE.SMART_INDEX)
  ]);
  const i18n = runtimeI18n(settings);
  const index = stored[STORAGE.SMART_INDEX] || [];
  const exactItem = status.authenticated ? findSmartIndexItem(index, text, {
    sourceLanguage: settings.sourceLanguage,
    translationLanguage: settings.translationLanguage
  }) : null;
  const fallbackItem = status.authenticated && !exactItem ? findSmartIndexItem(index, text) : null;
  const item = exactItem || fallbackItem;
  return {
    authenticated: status.authenticated,
    copy: buildSmartCaptureCopy(i18n, { sourceLanguage: settings.sourceLanguage, translationLanguage: settings.translationLanguage }),
    config: {
      savePageUrl: settings.savePageUrl !== false,
      savePageTitle: settings.savePageTitle !== false,
      saveContext: settings.saveContext !== false,
      themeMode: settings.themeMode || "system",
      uiLocale: settings.uiLocale || "system"
    },
    item,
    needsMeaningPreview: Boolean(item && (!exactItem || !String(item.primaryMeaning || "").trim()))
  };
}

async function previewSmartCapture(input) {
  const [status, settings] = await Promise.all([authStatus(), loadSettings()]);
  const i18n = runtimeI18n(settings);
  if (!status.authenticated) throw new Error(i18n.t("smart.signInRequired"));
  const text = normalizeSelectedText(input.text);
  if (!text) return buildSmartSensePreview({ meanings: [] });
  if (input.existingId) {
    try {
      const detail = await getVocabularyDetail(input.existingId);
      const sameTarget = String(detail?.translation_language || "").toLowerCase() === String(settings.translationLanguage || "").toLowerCase();
      const meanings = sameTarget && Array.isArray(detail?.meanings) ? detail.meanings : [];
      if (meanings.length) {
        return buildSmartSensePreview({
          provider: "library",
          meanings: meanings.map((meaning) => ({
            ...meaning,
            recommended: meaning?.is_primary === true || meaning?.selected === true
          }))
        });
      }
    } catch {
      // Fall through to lexical preview so a stale detail never blocks translation display.
    }
  }
  const preview = await previewVocabularySenses({
    text,
    source_language: settings.sourceLanguage,
    translation_language: settings.translationLanguage,
    item_type: inferItemType(text),
    context_sentence: settings.saveContext === false ? null : input.contextSentence || null
  });
  return buildSmartSensePreview(preview);
}

async function queueSmartCapture(input) {
  const [status, settings] = await Promise.all([authStatus(), loadSettings()]);
  if (!status.authenticated) throw new Error(runtimeI18n(settings).t("smart.signInRequired"));
  const installation = await chrome.storage.local.get(STORAGE.INSTALLATION_ID);
  const retained = applyCapturePrivacy({
    pageUrl: input.pageUrl ?? null,
    pageTitle: input.pageTitle ?? null,
    contextSentence: input.contextSentence ?? null,
    contextBefore: input.contextBefore ?? null,
    contextAfter: input.contextAfter ?? null,
    anchorData: input.anchorData || {}
  }, settings);
  const payload = buildCapturePayload({
    text: input.text,
    sourceLanguage: settings.sourceLanguage,
    translationLanguage: settings.translationLanguage,
    sourceType: "WEB",
    installationId: installation[STORAGE.INSTALLATION_ID] || null,
    pageUrl: retained.pageUrl,
    pageTitle: retained.pageTitle,
    contextSentence: retained.contextSentence,
    contextBefore: retained.contextBefore,
    contextAfter: retained.contextAfter,
    anchorData: retained.anchorData,
    preferredSense: input.preferredSense || null,
    metadata: { extension_version: chrome.runtime.getManifest().version, capture_surface: "selection_bubble" }
  });
  await enqueueCapture(payload);
  await rememberPendingSmartItem(payload.text);
  await updateOutboxBadge();
  const result = await flushAllOutboxes();
  const lookup = await smartLookup(payload.text);
  return { ...result.capture, item: lookup.item };
}

async function refreshSmartIndex() {
  const status = await authStatus();
  if (!status.authenticated) return [];
  const page = await getVocabulary(100);
  const index = buildSmartIndex(page.items);
  await chrome.storage.local.set({ [STORAGE.SMART_INDEX]: index });
  return index;
}

async function rememberPendingSmartItem(text) {
  const stored = await chrome.storage.local.get(STORAGE.SMART_INDEX);
  const index = Array.isArray(stored[STORAGE.SMART_INDEX]) ? stored[STORAGE.SMART_INDEX] : [];
  const normalized = normalizeSmartTerm(text);
  if (!normalized || index.some((item) => item?.normalized === normalized)) return;
  index.unshift({ normalized, id: null, displayText: String(text || "").trim(), primaryMeaning: "", phonetic: "", learningState: "NEW", enrichmentStatus: "PENDING_SYNC" });
  await chrome.storage.local.set({ [STORAGE.SMART_INDEX]: index.slice(0, 100) });
}

async function syncSmartCaptureRegistration(settings = null) {
  const current = settings || await loadSettings();
  try {
    await chrome.scripting.unregisterContentScripts({ ids: [SMART_CAPTURE_SCRIPT_ID] });
  } catch {
    // The script may not have been registered yet.
  }
  if (!current.smartCaptureEnabled) return { enabled: false, httpsGranted: false };
  const httpsGranted = await chrome.permissions.contains({ origins: [SMART_CAPTURE_HTTPS_PATTERN] }).catch(() => false);
  const matches = [];
  for (const pattern of SMART_CAPTURE_LOCAL_MATCHES) {
    if (await chrome.permissions.contains({ origins: [pattern] }).catch(() => false)) matches.push(pattern);
  }
  if (httpsGranted) matches.push(SMART_CAPTURE_HTTPS_PATTERN);
  if (matches.length === 0) return { enabled: true, httpsGranted: false, matches: [] };
  await chrome.scripting.registerContentScripts([{
    id: SMART_CAPTURE_SCRIPT_ID,
    js: ["smart-capture.js"],
    matches,
    runAt: "document_idle",
    persistAcrossSessions: true
  }]);
  const injectedTabs = await injectSmartCaptureIntoOpenTabs(matches);
  return { enabled: true, httpsGranted, matches, injectedTabs };
}

async function injectSmartCaptureIntoOpenTabs(matches = []) {
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({ url: matches });
  } catch {
    return 0;
  }
  let injected = 0;
  for (const tab of tabs) {
    if (!tab?.id || !isScriptableURL(tab.url || "")) continue;
    if (await injectSmartCaptureIntoTab(tab.id)) injected += 1;
  }
  return injected;
}

async function injectSmartCaptureIntoTabIfEnabled(tabId) {
  const settings = await loadSettings().catch(() => null);
  if (!settings?.smartCaptureEnabled) return false;
  return injectSmartCaptureIntoTab(tabId);
}

async function injectSmartCaptureIntoTab(tabId) {
  if (!tabId) return false;
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["smart-capture.js"]
    });
    return true;
  } catch {
    // Restricted pages, missing host permission, or tabs closing during reconciliation are safe to skip.
    return false;
  }
}

async function openSmartCaptureTarget(id = null) {
  const route = id ? `app.html#/library/${encodeURIComponent(id)}` : "app.html#/library";
  await chrome.tabs.create({ url: chrome.runtime.getURL(route) });
  return {};
}

async function answerReview(rating, durationMs, responseData = {}) {
  const card = await studySessions.current();
  if (!card) throw new Error("No study card is available");
  const installation = await chrome.storage.local.get(STORAGE.INSTALLATION_ID);
  const submission = buildReviewSubmission(card, rating, {
    installationId: installation[STORAGE.INSTALLATION_ID] || null,
    durationMs,
    responseData
  });
  await enqueueReview(submission);
  await chrome.notifications.clear(REVIEW_NOTIFICATION);
  await chrome.storage.session.remove(STORAGE.NOTIFICATION_REVIEW_CARD);
  const outbox = await flushAllOutboxes();
  const appliedReview = outbox.review.results?.find((item) => item.clientReviewId === submission.clientReviewId)?.result || null;
  const session = await studySessions.advance(rating, durationMs, responseData);
  if (session.completed && outbox.review.pending === 0) {
    try {
      await synchronizeReviews();
    } catch {
      // The scored review is durable; the safety alarm will repair delivery state.
    }
  }
  return {
    queued: outbox.review.pending > 0,
    failed: outbox.review.failed > 0,
    conflict: outbox.review.conflicts > 0,
    review: appliedReview,
    sessionCompleted: session.completed,
    session: session.status
  };
}

async function synchronizeReviews() {
  const status = await authStatus();
  if (!status.authenticated) {
    await chrome.storage.session.remove(STORAGE.NOTIFICATION_REVIEW_CARD);
    await chrome.alarms.clear(REVIEW_ALARM);
    await chrome.notifications.clear(REVIEW_NOTIFICATION);
    return { authenticated: false };
  }

  const outbox = await flushAllOutboxes();
  if (outbox.review.pending > 0) {
    await chrome.storage.session.remove(STORAGE.NOTIFICATION_REVIEW_CARD);
    await chrome.alarms.clear(REVIEW_ALARM);
    await chrome.notifications.clear(REVIEW_NOTIFICATION);
    return { authenticated: true, pendingReview: true };
  }
  const cards = await getDueReviews(1);
  if (cards.length > 0) {
    // Notification delivery owns a separate target. ACTIVE_REVIEW_CARD belongs
    // exclusively to the explicit study-session state machine; mixing the two
    // lets an abandoned/empty session erase the card that triggered a reminder.
    await chrome.storage.session.set({ [STORAGE.NOTIFICATION_REVIEW_CARD]: cards[0] });
    await chrome.alarms.clear(REVIEW_ALARM);
    const visibleNotifications = await chrome.notifications.getAll();
    if (!visibleNotifications[REVIEW_NOTIFICATION]) {
      const settings = await loadSettings();
      await chrome.notifications.create(REVIEW_NOTIFICATION, notificationOptions(chrome.runtime.getURL("icons/icon128.png"), runtimeI18n(settings)));
    }
    return { authenticated: true, due: true, cardId: cards[0].card_id };
  }

  await chrome.storage.session.remove(STORAGE.NOTIFICATION_REVIEW_CARD);
  await chrome.notifications.clear(REVIEW_NOTIFICATION);
  await scheduleNextReview();
  return { authenticated: true, due: false };
}

async function startDueStudySession() {
  const cards = await getDueReviews(30);
  return studySessions.start(cards, { dueCount: cards.length, newAvailable: 0 }, "due");
}

async function openNotificationReview() {
  await chrome.notifications.clear(REVIEW_NOTIFICATION);
  const stored = await chrome.storage.session.get(STORAGE.NOTIFICATION_REVIEW_CARD);
  const cached = stored[STORAGE.NOTIFICATION_REVIEW_CARD] || null;
  let source = "notification";
  let cards = [];

  try {
    const status = await authStatus();
    if (!status.authenticated) {
      source = "notification-signed-out";
    } else {
      const outbox = await flushAllOutboxes();
      if (outbox.review.pending > 0) {
        source = "notification-pending-sync";
      } else {
        cards = await getDueReviews(30);
        if (cards.length === 0) source = "notification-stale";
      }
    }
  } catch {
    if (cached) {
      cards = [cached];
      source = "notification-offline";
    } else {
      source = "notification-error";
    }
  }

  await studySessions.start(cards, { dueCount: cards.length, newAvailable: 0 }, source);
  await chrome.storage.session.remove(STORAGE.NOTIFICATION_REVIEW_CARD);
  await openReviewPage();
  return { source, cardId: cards[0]?.card_id || null, count: cards.length };
}

async function scheduleNextReview() {
  const nextDue = await getNextDue();
  const when = selectReviewAlarmTime(nextDue);
  await chrome.alarms.clear(REVIEW_ALARM);
  if (when != null) await chrome.alarms.create(REVIEW_ALARM, { when });
  return { when };
}

async function ensureSafetyAlarm() {
  const existing = await chrome.alarms.get(REVIEW_SAFETY_ALARM);
  if (!existing) {
    await chrome.alarms.create(REVIEW_SAFETY_ALARM, { periodInMinutes: REVIEW_SAFETY_PERIOD_MINUTES });
  }
}

async function flushAllOutboxes() {
  const capture = await flushCaptureOutbox((payload) => sendCapture(payload));
  const review = await flushReviewOutbox((cardId, payload) => sendReview(cardId, payload));
  await updateOutboxBadge({ capture, review });
  if (capture.sent > 0) await refreshSmartIndex().catch(() => {});
  return { capture, review };
}

async function getCombinedOutboxStatus() {
  const [capture, review] = await Promise.all([getOutboxStatus(), getReviewOutboxStatus()]);
  return {
    capture,
    review,
    pending: capture.pending + review.pending,
    failed: capture.failed + review.failed
  };
}

async function updateOutboxBadge(status = null) {
  const capture = status?.capture || await getOutboxStatus();
  const review = status?.review || await getReviewOutboxStatus();
  const pending = capture.pending + review.pending;
  const failed = capture.failed + review.failed;
  const count = pending + failed;
  await chrome.action.setBadgeText({ text: count ? String(Math.min(count, 99)) : "" });
  if (count) await chrome.action.setBadgeBackgroundColor({ color: failed ? "#b42318" : "#b54708" });
}

async function openReviewPage() {
  await chrome.tabs.create({ url: chrome.runtime.getURL("review.html") });
}

function runtimeI18n(settings) {
  return createI18n({ preference: settings?.uiLocale || "system", root: null });
}

async function syncContextMenu(settings = null) {
  const current = settings || await loadSettings();
  const title = runtimeI18n(current).t("capture.contextMenu");
  await new Promise((resolve) => chrome.contextMenus.removeAll(() => resolve()));
  chrome.contextMenus.create({ id: MENU_CAPTURE_SELECTION, title, contexts: ["selection"] });
  return { title };
}

async function restrictStorageAccess() {
  try {
    await chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
    await chrome.storage.session.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
  } catch {
    // No content script reads storage directly; auth remains in session storage.
  }
}

function isScriptableURL(url = "") {
  return url.startsWith("http://") || url.startsWith("https://");
}

function extractSelectionContext() {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  let node = range.commonAncestorContainer;
  if (node.nodeType === Node.TEXT_NODE) node = node.parentElement;
  const container = node?.closest?.("p,li,blockquote,article,section,main,div") || node;
  const context = String(container?.innerText || selection.toString()).replace(/\s+/g, " ").trim().slice(0, 8192);
  return {
    pageUrl: location.href,
    pageTitle: document.title,
    contextSentence: context || null,
    anchorData: {
      start_offset: range.startOffset,
      end_offset: range.endOffset
    }
  };
}
