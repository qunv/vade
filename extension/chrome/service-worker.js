import { MENU_CAPTURE_SELECTION, STORAGE } from "./lib/constants.js";
import { applyCapturePrivacy, buildCapturePayload } from "./lib/capture.js";
import {
  authStatus,
  getDueReviews,
  getHome,
  getLearningPreferences,
  getNextDue,
  getProgressOverview,
  getReminderPreferences,
  getReviewPreviews,
  getStudyQueue,
  getVocabulary,
  getVocabularyDetail,
  registerClient,
  retryVocabularyEnrichment,
  searchLibrary,
  selectVocabularyMeanings,
  sendCapture,
  sendReview,
  signIn,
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
import {
  buildSmartIndex,
  findSmartIndexItem,
  normalizeSmartTerm,
  SMART_CAPTURE_HTTPS_PATTERN,
  SMART_CAPTURE_LOCAL_MATCHES,
  SMART_CAPTURE_SCRIPT_ID
} from "./lib/smart-capture.js";

void restrictStorageAccess();

chrome.runtime.onInstalled.addListener(async () => {
  await restrictStorageAccess();
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_CAPTURE_SELECTION,
      title: "Save “%s” to vade",
      contexts: ["selection"]
    });
  });
  await ensureSafetyAlarm();
  await syncSmartCaptureRegistration();
  await synchronizeReviews();
});

chrome.runtime.onStartup.addListener(() => {
  void restrictStorageAccess();
  void flushAllOutboxes();
  void ensureSafetyAlarm();
  void syncSmartCaptureRegistration();
  void synchronizeReviews();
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
  void chrome.notifications.clear(REVIEW_NOTIFICATION);
  void openReviewPage();
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  handleMessage(message)
    .then((data) => sendResponse({ ok: true, data }))
    .catch((error) => sendResponse({ ok: false, error: String(error?.message || error) }));
  return true;
});

async function handleMessage(message) {
  switch (message?.type) {
    case "auth.signin": {
      const user = await signIn(message.email, message.password);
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
    case "auth.signout":
      await signOut();
      await chrome.storage.local.remove(STORAGE.SMART_INDEX);
      await chrome.storage.session.remove([STORAGE.ACTIVE_REVIEW_CARD, STORAGE.ACTIVE_STUDY_SESSION, STORAGE.LAST_STUDY_SUMMARY]);
      await chrome.alarms.clear(REVIEW_ALARM);
      await chrome.notifications.clear(REVIEW_NOTIFICATION);
      return {};
    case "auth.status":
      return authStatus();
    case "settings.get":
      return loadSettings();
    case "settings.save": {
      const settings = await saveSettings(message.settings || {});
      await syncSmartCaptureRegistration(settings);
      return settings;
    }
    case "smart.lookup":
      return smartLookup(message.text);
    case "smart.capture":
      return queueSmartCapture(message.capture || {});
    case "smart.open":
      return openSmartCaptureTarget(message.id);
    case "smart.registration.sync":
      return syncSmartCaptureRegistration();
    case "capture.manual":
      return queueManualCapture(message.capture || {});
    case "capture.status":
      return getOutboxStatus();
    case "vocabulary.list":
      return getVocabulary(message.limit || 100);
    case "library.search":
      return searchLibrary(message.query || {});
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
      return getCurrentReviewCard();
    case "review.session.status":
      return getStudySessionStatus();
    case "review.session.summary":
      return getLastStudySummary();
    case "review.session.reset":
      return resetStudySession();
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

async function queueManualCapture(input) {
  const settings = await loadSettings();
  const state = await chrome.storage.local.get(STORAGE.INSTALLATION_ID);
  const payload = buildCapturePayload({
    ...input,
    sourceLanguage: input.sourceLanguage || settings.sourceLanguage,
    translationLanguage: input.translationLanguage || settings.translationLanguage,
    sourceType: "MANUAL",
    installationId: state[STORAGE.INSTALLATION_ID] || null,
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
  return {
    authenticated: status.authenticated,
    config: {
      savePageUrl: settings.savePageUrl !== false,
      savePageTitle: settings.savePageTitle !== false,
      saveContext: settings.saveContext !== false
    },
    item: status.authenticated ? findSmartIndexItem(stored[STORAGE.SMART_INDEX] || [], text) : null
  };
}

async function queueSmartCapture(input) {
  const status = await authStatus();
  if (!status.authenticated) throw new Error("Sign in to vade before saving");
  const settings = await loadSettings();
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
  return { enabled: true, httpsGranted, matches };
}

async function openSmartCaptureTarget(id = null) {
  const route = id ? `app.html#/library/${encodeURIComponent(id)}` : "app.html#/library";
  await chrome.tabs.create({ url: chrome.runtime.getURL(route) });
  return {};
}

async function answerReview(rating, durationMs, responseData = {}) {
  const card = await getCurrentReviewCard();
  if (!card) throw new Error("No study card is available");
  const installation = await chrome.storage.local.get(STORAGE.INSTALLATION_ID);
  const submission = buildReviewSubmission(card, rating, {
    installationId: installation[STORAGE.INSTALLATION_ID] || null,
    durationMs,
    responseData
  });
  await enqueueReview(submission);
  await chrome.notifications.clear(REVIEW_NOTIFICATION);
  const outbox = await flushAllOutboxes();
  const session = await advanceStudySession(rating, durationMs, responseData);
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
    sessionCompleted: session.completed,
    session: session.status
  };
}

async function getCurrentReviewCard() {
  const session = await ensureStudySession();
  const card = session.cards[session.index] || null;
  if (card) await chrome.storage.session.set({ [STORAGE.ACTIVE_REVIEW_CARD]: card });
  else await chrome.storage.session.remove(STORAGE.ACTIVE_REVIEW_CARD);
  return card;
}

async function ensureStudySession() {
  const stored = await chrome.storage.session.get(STORAGE.ACTIVE_STUDY_SESSION);
  if (stored[STORAGE.ACTIVE_STUDY_SESSION]?.cards) return stored[STORAGE.ACTIVE_STUDY_SESSION];
  const status = await authStatus();
  if (!status.authenticated) return { cards: [], index: 0, startedAt: Date.now(), stats: emptyStudyStats() };
  const queue = await getStudyQueue(30);
  const session = {
    cards: queue.items,
    index: 0,
    startedAt: Date.now(),
    dueCount: queue.dueCount,
    newAvailable: queue.newAvailable,
    stats: emptyStudyStats()
  };
  await chrome.storage.session.set({ [STORAGE.ACTIVE_STUDY_SESSION]: session });
  return session;
}

async function getStudySessionStatus() {
  const session = await ensureStudySession();
  return studySessionStatus(session);
}

async function advanceStudySession(rating, durationMs, responseData) {
  const session = await ensureStudySession();
  const card = session.cards[session.index] || null;
  if (!card) return { completed: true, status: studySessionStatus(session) };
  const key = ["again", "hard", "good", "easy"][Number(rating) - 1];
  if (key) session.stats[key] += 1;
  session.stats.answered += 1;
  session.stats.durationMs += Math.max(0, Number(durationMs) || 0);
  if (card.is_new) session.stats.newIntroduced += 1;
  if (responseData?.hint_used) session.stats.hintsUsed += 1;
  session.index += 1;
  const completed = session.index >= session.cards.length;
  if (completed) {
    const summary = {
      ...session.stats,
      total: session.cards.length,
      startedAt: session.startedAt,
      completedAt: Date.now()
    };
    await chrome.storage.session.set({ [STORAGE.LAST_STUDY_SUMMARY]: summary });
    await chrome.storage.session.remove([STORAGE.ACTIVE_STUDY_SESSION, STORAGE.ACTIVE_REVIEW_CARD]);
    return { completed: true, status: { ...studySessionStatus(session), completed: true } };
  }
  await chrome.storage.session.set({
    [STORAGE.ACTIVE_STUDY_SESSION]: session,
    [STORAGE.ACTIVE_REVIEW_CARD]: session.cards[session.index]
  });
  return { completed: false, status: studySessionStatus(session) };
}

async function getLastStudySummary() {
  const stored = await chrome.storage.session.get(STORAGE.LAST_STUDY_SUMMARY);
  return stored[STORAGE.LAST_STUDY_SUMMARY] || null;
}

async function resetStudySession() {
  await chrome.storage.session.remove([STORAGE.ACTIVE_STUDY_SESSION, STORAGE.ACTIVE_REVIEW_CARD, STORAGE.LAST_STUDY_SUMMARY]);
  return getStudySessionStatus();
}

function studySessionStatus(session) {
  return {
    index: session.index,
    total: session.cards.length,
    current: Math.min(session.index + 1, session.cards.length),
    remaining: Math.max(0, session.cards.length - session.index),
    dueCount: Number(session.dueCount || 0),
    newAvailable: Number(session.newAvailable || 0),
    stats: session.stats || emptyStudyStats(),
    completed: session.cards.length > 0 && session.index >= session.cards.length
  };
}

function emptyStudyStats() {
  return { answered: 0, again: 0, hard: 0, good: 0, easy: 0, hintsUsed: 0, newIntroduced: 0, durationMs: 0 };
}

async function synchronizeReviews() {
  const status = await authStatus();
  if (!status.authenticated) {
    await chrome.alarms.clear(REVIEW_ALARM);
    await chrome.notifications.clear(REVIEW_NOTIFICATION);
    return { authenticated: false };
  }

  const outbox = await flushAllOutboxes();
  if (outbox.review.pending > 0) {
    await chrome.storage.session.remove(STORAGE.ACTIVE_REVIEW_CARD);
    await chrome.alarms.clear(REVIEW_ALARM);
    await chrome.notifications.clear(REVIEW_NOTIFICATION);
    return { authenticated: true, pendingReview: true };
  }
  const cards = await getDueReviews(1);
  if (cards.length > 0) {
    await chrome.storage.session.set({ [STORAGE.ACTIVE_REVIEW_CARD]: cards[0] });
    await chrome.alarms.clear(REVIEW_ALARM);
    const visibleNotifications = await chrome.notifications.getAll();
    if (!visibleNotifications[REVIEW_NOTIFICATION]) {
      await chrome.notifications.create(REVIEW_NOTIFICATION, notificationOptions(chrome.runtime.getURL("icons/icon128.png")));
    }
    return { authenticated: true, due: true };
  }

  await chrome.storage.session.remove(STORAGE.ACTIVE_REVIEW_CARD);
  await chrome.notifications.clear(REVIEW_NOTIFICATION);
  await scheduleNextReview();
  return { authenticated: true, due: false };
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
