// Disposable real-extension visual fixtures. Never connects to the user's API or profile.
import { chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { buildSmartIndex } from '../extension/chrome/lib/smart-capture.js';

const outputOption = process.argv.indexOf('--out');
const output = resolve(outputOption >= 0 ? process.argv[outputOption + 1] : '.runtime/ui-review/current');
const extensionOption = process.argv.indexOf('--extension');
const extension = resolve(extensionOption >= 0 ? process.argv[extensionOption + 1] : 'extension/chrome');
const timingOnly = process.argv.includes('--timing-only');
const fixedDate = '2026-10-27T08:00:00Z';
const items = [
  ['resilient', 'kiên cường, có khả năng phục hồi', '/rɪˈzɪliənt/', 'LEARNING'],
  ['serendipity', 'sự tình cờ may mắn', '/ˌserənˈdɪpəti/', 'NEW'],
  ['gain traction', 'dần được chú ý hoặc ủng hộ', '', 'DUE'],
  ['at a crossroads', 'ở một bước ngoặt quan trọng', '', 'NEW'],
  ['nuance', 'sắc thái tinh tế', '/ˈnjuːɑːns/', 'MATURE'],
].map(([term, meaning, phonetic, state], i) => ({ id: `word-${i}`, display_text: term, primary_meaning: meaning, phonetic, learning_state: state, item_type: term.includes(' ') ? 'PHRASE' : 'WORD', source_language: 'en', translation_language: 'vi', enrichment_status: 'READY', due_at: '2026-10-28T08:00:00Z', favorite: i === 0 }));
const card = { card_id: 'card-1', user_vocabulary_id: 'word-0', source_language: 'en', translation_language: 'vi', display_text: 'resilient', primary_meaning: items[0].primary_meaning, phonetic: items[0].phonetic, example_sentence: 'A resilient community can recover from difficult times.', example_translation: 'Một cộng đồng kiên cường có thể phục hồi sau những giai đoạn khó khăn.', card_type: 'RECALL_MEANING', schedule_version: 1, is_new: false };
let mode = 'ready';
const preferences = { new_cards_per_day: 10, review_goal_per_day: 20, desired_retention: 0.9, preferred_source_language: 'en', preferred_target_language: 'vi', preferred_pronunciation_locale: 'en-US' };
const articles = [
  ['A small habit that makes room for new ideas', 'Small, consistent changes can help communities build a more resilient future.', 'Work & life'],
  ['Cities find a quieter way to move', 'New transport projects are starting to gain traction in busy cities.', 'World'],
].map(([title, summary, topic], i) => ({ id: `article-${i}`, title, summary, topic, topics: [topic], topic_ids: [`topic-${i}`], publisher: 'Vade fixture', source_name: 'Vade fixture', published_at: fixedDate, url: `https://example.test/story-${i}`, recommended_rank: i + 1, difficulty: 'B2', reading_minutes: 4, expressions: [{ id: `expression-${i}`, text: 'gain traction', meaning: 'dần được chú ý hoặc ủng hộ', meaning_language: 'vi', kind: 'COLLOCATION', cefr_level: 'B2' }] }));
const mistakes = [{ domain: 'GRAMMAR', target_key: 'present-perfect', attempts: 4, mistakes: 2, recent_wrong: 1, accuracy: 0.5 }];
const server = createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost');
  response.setHeader('access-control-allow-origin', '*');
  response.setHeader('cache-control', 'no-store');
  response.setHeader('access-control-allow-headers', '*');
  response.setHeader('access-control-allow-methods', 'GET,POST,PATCH,OPTIONS');
  if (request.method === 'OPTIONS') { response.writeHead(204); response.end(); return; }
  if (mode === 'error' && url.pathname === '/v1/home') { response.writeHead(503); response.end(JSON.stringify({ error: { message: 'Fixture unavailable' } })); return; }
  if (url.pathname === '/host') { response.setHeader('content-type', 'text/html'); response.end('<!doctype html><title>Capture fixture</title><button>Before reading</button><p style="margin:100px 20px;font:20px/1.7 system-ui">A resilient community keeps learning together.</p><button>After reading</button>'); return; }
  let data = {};
  if (url.pathname === '/v1/home') data = mode === 'first-use' ? { due_count: 0, new_count: 0, new_available: 0, introduced_today: 0, preferences, recent: [] } : { due_count: mode === 'complete' ? 0 : 12, new_count: 3, new_available: mode === 'complete' ? 0 : 3, introduced_today: mode === 'complete' ? 10 : 2, preferences, recent: items.slice(0, 2), timezone: 'Asia/Ho_Chi_Minh' };
  else if (url.pathname === '/v1/library') data = { items: mode === 'empty' ? [] : items.filter(item => !url.searchParams.get('q') || `${item.display_text} ${item.primary_meaning}`.includes(url.searchParams.get('q'))), total: mode === 'empty' ? 0 : items.length };
  else if (url.pathname === '/v1/learning-preferences') data = preferences;
  else if (url.pathname === '/v1/reminder-preferences') data = { enabled: false, timezone: 'Asia/Ho_Chi_Minh', quiet_hours_start: '22:00', quiet_hours_end: '08:00', max_notifications_per_day: 3, min_interval_minutes: 60 };
  else if (url.pathname === '/v1/auth/password') data = { has_password: true };
  else if (url.pathname === '/v1/reading/today') data = { date: '2026-10-27', timezone: 'Asia/Ho_Chi_Minh', articles, topics: articles.map((article, i) => ({ id: `topic-${i}`, label: article.topic, article_count: 1, recommended_article_id: article.id })), sources: [] };
  else if (url.pathname === '/v1/practice/mistakes') data = { items: mistakes };
  else if (url.pathname === '/v1/progress/overview') data = { reviews_today: 8, remembered_rate_30d: 0.86, remembered_reviews_30d: 86, total_reviews_30d: 100, streak_days: 5, due_now: 12, new_waiting: 3, new_daily_limit: 10, workload: [12, 8, 4, 10, 3, 7, 5].map((count, i) => ({ date: new Date(Date.UTC(2026, 9, 27 + i)).toISOString().slice(0, 10), count, planned_new: i === 0 ? 3 : 0 })) };
  else if (url.pathname === '/v1/study/queue' || url.pathname === '/v1/reviews/due') data = { items: [card], due_count: 1, new_available: 0 };
  else if (url.pathname === '/v1/vocabulary/senses/preview') data = { provider: 'fixture', meanings: [{ position: 1, meaning_text: items[0].primary_meaning, part_of_speech: 'adjective', definition_en: 'able to recover after difficulty', recommended: true }] };
  else if (url.pathname.endsWith('/answer')) data = { card_id: card.card_id, schedule_version: 2, due_at: new Date(Date.now() + 86400_000).toISOString() };
  else if (url.pathname.endsWith('/previews')) data = { items: [1, 2, 3, 4].map(rating => ({ rating, scheduled_days: rating, due_at: new Date(Date.now() + rating * 86400_000).toISOString() })) };
  else if (url.pathname.startsWith('/v1/vocabulary/word-')) {
    const item = items.find(item => item.id === url.pathname.split('/').pop()) || items[0];
    data = { id: item.id, item: { display_text: item.display_text, language: 'en', item_type: item.item_type, pronunciations: [{ phonetic: item.phonetic, is_primary: true }] }, translation_language: 'vi', meanings: [{ id: 'meaning-1', meaning_text: item.primary_meaning, part_of_speech: 'adjective', selected: true, is_primary: true, examples: [{ sentence: card.example_sentence, translation: card.example_translation }] }], contexts: [{ context_sentence: card.example_sentence, page_title: 'A useful idea', page_url: 'https://example.test/story' }], enrichment: { status: 'READY' }, favorite: true, status: 'ACTIVE', version: 1, tags: ['reading'], cards: [], custom_meaning: null, personal_note: 'Remember: recover and keep going.' };
  }
  response.setHeader('content-type', 'application/json');
  if (mode === 'loading' && url.pathname === '/v1/reading/today') { setTimeout(() => response.end(JSON.stringify({ data })), 1800); return; }
  response.end(JSON.stringify({ data }));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
await mkdir(output, { recursive: true });
const context = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`] });
const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
const id = new URL(worker.url()).host;
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const records = [];
async function sizeOf(dir) { let size = 0; for (const entry of await readdir(dir, { withFileTypes: true })) { if (entry.name === 'node_modules') continue; const path = resolve(dir, entry.name); size += entry.isDirectory() ? await sizeOf(path) : (await stat(path)).size; } return size; }
async function settings(themeMode, uiLocale) {
  await page.goto(`chrome-extension://${id}/popup.html`);
  await worker.evaluate(async ({ origin, themeMode, uiLocale }) => {
    await chrome.storage.session.set({ 'auth.access': 'visual-fixture-token', user: { id: 'visual-fixture', email: 'fixture@example.test' } });
    await chrome.storage.local.set({ settings: { apiBaseUrl: origin, themeMode, uiLocale, sourceLanguage: 'en', translationLanguage: 'vi', savePageUrl: false, savePageTitle: false, saveContext: false } });
    await chrome.storage.session.remove(['activeStudySession', 'lastStudySummary']);
  }, { origin, themeMode, uiLocale });
}
async function capture(name, relative, selector, width, fullPage = false) {
  if (relative === 'app.html#/home') await worker.evaluate(() => chrome.storage.session.remove(['activeStudySession', 'lastStudySummary']));
  await page.setViewportSize({ width, height: width < 768 ? 812 : 960 });
  const start = performance.now();
  const target = `chrome-extension://${id}/${relative}`;
  if (page.url() === target) await page.reload();
  else await page.goto(target);
  await page.locator(selector).first().waitFor({ state: 'visible', timeout: 10000 }).catch(async error => {
    await page.screenshot({ path: resolve(output, 'fixture-failure.png') });
    console.error(await page.locator('body').innerText());
    throw error;
  });
  await page.evaluate(() => document.fonts.ready);
  const usefulMs = Math.round(performance.now() - start);
  const audit = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const rgba = color => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1); const c = [...ctx.getImageData(0, 0, 1, 1).data]; return [c[0], c[1], c[2], c[3] / 255]; };
    const blend = (front, back) => front.slice(0, 3).map((c, i) => c * front[3] + back[i] * (1 - front[3]));
    const luminance = rgb => rgb.map(c => c / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4).reduce((n, c, i) => n + c * [.2126, .7152, .0722][i], 0);
    const visible = el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
    const text = [...document.querySelectorAll('body *')].filter(el => visible(el) && [...el.childNodes].some(node => node.nodeType === 3 && node.textContent.trim()) && !el.closest('svg,script,style,.sr-only,[aria-hidden="true"]')).map(el => {
      const style = getComputedStyle(el);
      let background = [255, 255, 255];
      const ancestors = []; for (let current = el; current; current = current.parentElement) ancestors.unshift(current);
      for (const ancestor of ancestors) background = blend(rgba(getComputedStyle(ancestor).backgroundColor), background);
      const foreground = blend(rgba(style.color), background);
      const a = luminance(foreground), b = luminance(background);
      const contrast = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
      const size = parseFloat(style.fontSize);
      const required = size >= 24 || (size >= 18.66 && parseFloat(style.fontWeight) >= 700) ? 3 : 4.5;
      return { selector: typeof el.className === 'string' ? el.className : el.tagName, text: el.textContent.trim().slice(0, 70), size, contrast: Math.round(contrast * 100) / 100, contrastFail: contrast < required && !el.closest(':disabled') };
    });
    const smallControls = [...document.querySelectorAll('button,a[href],summary,input,select,textarea')].filter(el => {
      if (!visible(el) || el.closest('p, .sr-only')) return false;
      if (el.matches('input[type="checkbox"],input[type="radio"]') && el.closest('label')?.getBoundingClientRect().height >= 44) return false;
      const bounds = el.getBoundingClientRect();
      return bounds.width < 44 || bounds.height < 44;
    }).map(el => ({ selector: el.id || el.className || el.tagName, width: Math.round(el.getBoundingClientRect().width), height: Math.round(el.getBoundingClientRect().height) }));
    const overflow = document.documentElement.scrollWidth > innerWidth;
    const overflowElements = overflow ? [...document.querySelectorAll('body *')].filter(el => visible(el) && !el.closest('.sr-only,.skip-link') && (el.getBoundingClientRect().right > innerWidth + 1 || el.getBoundingClientRect().left < -1)).map(el => ({ selector: el.className || el.tagName, right: Math.round(el.getBoundingClientRect().right) })).slice(0, 12) : [];
    return { overflow, overflowElements, smallestTextPx: Math.min(...text.map(item => item.size)), smallTextCount: text.filter(item => item.size < 13).length, contrastFailures: text.filter(item => item.contrastFail), smallControls, title: document.title };
  });
  const filename = `${name}-${width}.png`;
  await page.screenshot({ path: resolve(output, filename), fullPage });
  records.push({ name, width, usefulMs, ...audit, image: filename });
  console.log(`${name} ${width}px ${usefulMs}ms overflow=${audit.overflow} smallText=${audit.smallTextCount} contrast=${audit.contrastFailures.length} smallControls=${audit.smallControls.length}`);
}
async function currentCapture(name, width) {
  const filename = `${name}-${width}.png`;
  await page.screenshot({ path: resolve(output, filename), animations: 'disabled' });
  records.push({ name, width, image: filename });
}
async function captureBubble(theme) {
  await settings(theme, theme === 'light' ? 'vi' : 'en');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${origin}/host`);
  await worker.evaluate(async ({ origin }) => {
    const tabs = await chrome.tabs.query({ url: `${origin}/host` });
    const stored = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...stored.settings, smartCaptureEnabled: true }, smartCaptureIndex: [] });
    await chrome.scripting.executeScript({ target: { tabId: tabs[0].id }, files: ['smart-capture.js'] });
  }, { origin });
  async function selectTerm() {
    await page.evaluate(() => {
      const paragraph = document.querySelector('p'); const text = paragraph.firstChild; const start = text.textContent.indexOf('resilient');
      const range = document.createRange(); range.setStart(text, start); range.setEnd(text, start + 9);
      const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range);
      paragraph.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, composed: true }));
    });
  }
  await selectTerm();
  await page.locator('#vade-smart-capture-host .shell[data-state="preview-ready"]').waitFor({ state: 'visible' });
  await currentCapture(`capture-preview-${theme}`, 375);
  await page.keyboard.press('Escape');
  await worker.evaluate(index => chrome.storage.local.set({ smartCaptureIndex: index }), buildSmartIndex(items));
  await selectTerm();
  await page.locator('#vade-smart-capture-host .shell[data-state="saved"]').waitFor({ state: 'visible' });
  await currentCapture(`capture-saved-${theme}`, 375);
}
try {
  if (!timingOnly) {
  for (const [theme, locale] of process.argv.includes('--states-only') ? [] : [['light', 'vi'], ['dark', 'en']]) {
    await settings(theme, locale);
    for (const width of [320, 375, 768, 1024, 1440]) {
      for (const [name, route, selector] of [['today', 'home', '.today-focus'], ['library', 'library', '.word-row'], ['detail', 'library/word-0', '.detail-title'], ['reading', 'reading', '.reading-head'], ['grammar', 'grammar', '.grammar-start-card'], ['lesson', 'grammar/present-perfect', '.grammar-quick-check'], ['ipa', 'ipa', '.ipa-page'], ['progress', 'progress', '.progress-stats'], ['mistakes', 'mistakes', '.mistake-page, .mistakes-page, h1'], ['settings', 'settings', '#full-settings']]) {
        await capture(`${name}-${theme}-${locale}`, `app.html#/${route}`, selector, width, name === 'lesson');
      }
      await capture(`study-${theme}-${locale}`, 'review.html', '#review-card', width);
      await page.locator('#reveal').click();
      await page.locator('#ratings').waitFor({ state: 'visible' });
      await page.locator('#ratings').evaluate(element => Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished)));
      await page.locator('#answer-area').evaluate(element => Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished)));
      const filename = `study-answer-${theme}-${locale}-${width}.png`;
      await page.screenshot({ path: resolve(output, filename) });
      records.push({ name: `study-answer-${theme}-${locale}`, width, image: filename });
    }
    await capture(`popup-${theme}-${locale}`, 'popup.html', '#capture-form', 404);
    for (const [name, route, selector] of [['grammar-group', 'grammar/group/tenses-time', '.grammar-subgroup'], ['grammar-practice', 'grammar?tab=practice', '.grammar-practice-card'], ['grammar-produce', 'grammar?tab=produce', '.grammar-production-card'], ['listening', 'ipa?tab=listening', '.listening-lab'], ['speaking', 'ipa?tab=speaking', '.speaking-practice']]) {
      await capture(`${name}-${theme}-${locale}`, `app.html#/${route}`, selector, 375);
    }
  }
  await settings('light', 'en');
  await worker.evaluate(() => chrome.storage.session.remove(['activeStudySession', 'lastStudySummary']));
  mode = 'complete'; await capture('today-complete', 'app.html#/home', '.caught-up', 375);
  mode = 'first-use'; await capture('today-first-use', 'app.html#/home', '[data-core-mode="empty"]', 375);
  mode = 'empty'; await capture('library-empty', 'app.html#/library', '.library-empty', 375);
  await capture('library-no-results', 'app.html#/library?q=missing', '.library-empty', 375);
  mode = 'loading'; await capture('reading-loading', 'app.html#/reading', '.reading-prep', 375);
  mode = 'error'; await capture('today-error', 'app.html#/home', '.error-state', 375);
  mode = 'ready';
  await capture('reading-reflection', 'app.html#/reading', '.reading-head', 375);
  await page.locator('.reading-expression-launcher').first().click();
  await page.locator('.reading-expression-drawer.is-open').waitFor();
  await currentCapture('reading-reflection-open', 375);
  await capture('settings-form', 'app.html#/settings', '#full-settings', 375);
  await page.locator('[name="new_cards_per_day"]').fill('12');
  await page.locator('#settings-save-bar').scrollIntoViewIfNeeded();
  await currentCapture('settings-unsaved', 375);
  await capture('popup-before-offline', 'popup.html', '#capture-form', 404);
  await context.setOffline(true);
  await page.locator('#capture-text').fill('fixture offline word');
  await page.locator('#capture-form [type="submit"]').click();
  await page.waitForFunction(() => document.querySelector('#message')?.textContent.includes('Saved locally'));
  await currentCapture('capture-pending-offline', 404);
  await context.setOffline(false);
  await worker.evaluate(() => chrome.storage.local.remove(['captureOutbox', 'captureFailedOutbox']));
  for (const theme of ['light', 'dark']) await captureBubble(theme);
  }
  await settings('light', 'en');
  await page.setViewportSize({ width: 1440, height: 960 });
  const timing = [];
  const settledTiming = [];
  for (let i = 0; i < 5; i++) {
    const target = `chrome-extension://${id}/app.html#/home`;
    const start = performance.now();
    if (page.url() === target) await page.reload(); else await page.goto(target);
    await page.locator('.today-focus').waitFor();
    timing.push(Math.round(performance.now() - start));
    await page.evaluate(() => document.fonts.ready);
    settledTiming.push(Math.round(performance.now() - start));
  }
  if (!timingOnly) {
  await worker.evaluate(() => chrome.storage.session.clear());
  await capture('auth-app', 'app.html#/home', '#app-signin', 375);
  await capture('auth-popup', 'popup.html', '#signin-form', 404);
  await capture('auth-study', 'review.html', '#empty', 375);
  }
  const summary = { capturedAt: new Date().toISOString(), extensionSourceBytes: await sizeOf(extension), timingViewport: { width: 1440, height: 960 }, homeUsefulMs: timing, homeMedianMs: [...timing].sort((a, b) => a - b)[2], homeSettledMs: settledTiming, homeSettledMedianMs: [...settledTiming].sort((a, b) => a - b)[2], errors, records };
  await writeFile(resolve(output, 'report.json'), JSON.stringify(summary, null, 2));
  await writeFile(resolve(output, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Vade UI review</title><style>body{margin:32px;background:#f5f2e9;font:16px/1.6 system-ui;color:#25231f}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:24px}figure{margin:0;padding:16px;background:#fffefa;border:1px solid #d9d3c5;border-radius:20px}img{max-width:100%;max-height:720px;object-fit:contain;object-position:top}a{color:inherit}pre{white-space:pre-wrap}</style><h1>Vade · UI review</h1><p>Disposable fixtures · ${records.length} captures · median Today ${summary.homeMedianMs}ms · extension source tree ${summary.extensionSourceBytes} bytes (not release ZIP)</p><main>${records.map(record => `<figure><figcaption>${record.name} · ${record.width}px</figcaption><a href="${record.image}"><img loading="lazy" src="${record.image}" alt="${record.name}"></a></figure>`).join('')}</main>`);
  assert.deepEqual(errors, [], 'Runtime page errors');
  console.log(`Report: ${resolve(output, 'index.html')}`);
} finally { await context.close(); await new Promise(resolve => server.close(resolve)); }
