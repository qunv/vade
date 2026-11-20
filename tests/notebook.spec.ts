import { expect, test } from './fixtures';
import type { BrowserContext, Page } from '@playwright/test';

async function mockNotebook(context: BrowserContext) {
  await context.route('http://localhost:18081/**', async route => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown = {};
    if (path === '/v1/home') data = { due_count: 0, new_count: 0, new_available: 0, introduced_today: 0, recent: [], preferences: { new_cards_per_day: 10 } };
    else if (path === '/v1/learning-preferences') data = { new_cards_per_day: 10, review_goal_per_day: 20, desired_retention: .9, preferred_source_language: 'en', preferred_target_language: 'vi' };
    else if (path === '/v1/library' || path === '/v1/practice/mistakes') data = { items: [], total: 0 };
    else if (path === '/v1/reading/today') data = { articles: [], topics: [], date: '2026-10-27' };
    else if (path === '/v1/progress/overview') data = { due_now: 12, reviews_today: 8, remembered_rate_30d: .86, total_reviews_30d: 100, remembered_reviews_30d: 86, workload: [12, 8, 4, 10, 3, 7, 5].map((count, i) => ({ date: new Date(Date.UTC(2026, 9, 27 + i)).toISOString().slice(0, 10), count, planned_new: 3 })) };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data }) });
  });
}

async function bootstrap(page: Page, extensionId: string) {
  await page.goto(`chrome-extension://${extensionId}/popup.html`);
  await page.locator('#signin-form').waitFor({ state: 'visible' });
  await page.evaluate(() => chrome.storage.session.set({ 'auth.access': 'notebook-fixture', user: { id: 'notebook-fixture', email: 'fixture@example.test' } }));
}

test('first use offers a first capture rather than claiming the learner has completed reviews', async ({ context, page, extensionId }) => {
  await mockNotebook(context);
  await bootstrap(page, extensionId);
  await page.goto(`chrome-extension://${extensionId}/app.html#/home`);
  await expect(page.locator('.today-focus')).toHaveAttribute('data-core-mode', 'empty');
  await expect(page.getByRole('heading', { name: 'A few words worth keeping.' })).toBeVisible();
  await expect(page.locator('.today-focus .primary')).toHaveAttribute('href', '#/reading');
  await expect(page.locator('.today-focus')).toContainText('You choose when to start learning it.');
  expect(await page.evaluate(async () => (await chrome.storage.session.get('activeStudySession')).activeStudySession)).toBeUndefined();
});

test('narrow navigation preserves all utility destinations and keyboard focus', async ({ context, page, extensionId }) => {
  await mockNotebook(context);
  await bootstrap(page, extensionId);
  await page.setViewportSize({ width: 320, height: 667 });
  await page.goto(`chrome-extension://${extensionId}/app.html#/home`);
  await expect(page.locator('.today-focus')).toBeVisible();
  await expect(page.locator('.nav a')).toHaveCount(5);
  const toggle = page.locator('.mobile-utilities > summary');
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.mobile-utilities')).toHaveAttribute('open', '');
  const links = page.locator('.mobile-utilities nav a');
  await expect(links).toHaveCount(3);
  const sizes = await links.evaluateAll(elements => elements.map(el => ({ width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height })));
  expect(sizes.every(size => size.width >= 44 && size.height >= 44)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
  await expect(page.locator('.mobile-utilities')).not.toHaveAttribute('open', '');
  await toggle.click();
  await page.locator('.mobile-utilities [href="#/settings"]').click();
  await expect(page.locator('#full-settings')).toBeVisible();
  await expect(page.locator('.mobile-utilities')).not.toHaveAttribute('open', '');
  await expect(page.locator('#view')).toBeFocused();
  await expect(page.locator('.mobile-utilities [href="#/settings"]')).toHaveAttribute('aria-current', 'page');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('shared notebook assets work offline and appearance does not alter learning preferences', async ({ context, page, extensionId }) => {
  const remoteAssets: string[] = [];
  context.on('request', request => {
    if (request.resourceType() === 'font' && /^https?:/.test(request.url())) remoteAssets.push(request.url());
  });
  await page.goto(`chrome-extension://${extensionId}/popup.html`);
  await page.locator('#signin-form').waitFor({ state: 'visible' });
  await context.setOffline(true);
  for (const themeMode of ['dark', 'light']) {
    await context.serviceWorkers()[0].evaluate(async themeMode => {
      await chrome.storage.local.set({ settings: { apiBaseUrl: 'http://localhost:18081', themeMode, uiLocale: 'en', sourceLanguage: 'en', translationLanguage: 'vi' } });
    }, themeMode);
    for (const path of ['app.html#/home', 'popup.html', 'review.html']) {
      await page.goto(`chrome-extension://${extensionId}/${path}`);
      await expect(page.locator('html')).toHaveAttribute('data-theme', themeMode);
      await page.evaluate(() => document.fonts.load('16px "Be Vietnam Pro"', 'Tiếng Việt: từ vựng, kiên cường'));
      expect(await page.evaluate(() => document.fonts.check('16px "Be Vietnam Pro"', 'Tiếng Việt: từ vựng, kiên cường'))).toBe(true);
    }
  }
  expect(remoteAssets).toEqual([]);
  const stored = await page.evaluate(async () => (await chrome.storage.local.get('settings')).settings);
  expect(stored.sourceLanguage).toBe('en');
  expect(stored.translationLanguage).toBe('vi');
});

test('lesson and pronunciation tabs support manual keyboard activation', async ({ context, page, extensionId }) => {
  await mockNotebook(context);
  await bootstrap(page, extensionId);
  await page.goto(`chrome-extension://${extensionId}/app.html#/grammar`);
  const learn = page.getByRole('tab', { name: 'Learn', exact: true });
  await expect(learn).toHaveAttribute('aria-selected', 'true');
  await learn.focus();
  await page.keyboard.press('ArrowRight');
  const practice = page.getByRole('tab', { name: 'Adaptive practice' });
  await expect(practice).toBeFocused();
  await expect(learn).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Space');
  await expect(page).toHaveURL(/grammar\?tab=practice$/);
  await expect(page.getByRole('tab', { name: 'Adaptive practice' })).toHaveAttribute('aria-selected', 'true');
  await page.goto(`chrome-extension://${extensionId}/app.html#/ipa`);
  const explore = page.locator('[data-ipa-section="explore"]');
  await expect(explore).toHaveAttribute('aria-selected', 'true');
  await explore.focus();
  await page.keyboard.press('End');
  await expect(page.locator('[data-ipa-section="speaking"]')).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.locator('[data-ipa-section="speaking"]')).toHaveAttribute('aria-selected', 'true');
});

test('seven-day workload stays readable without page overflow at 320px and larger text', async ({ context, page, extensionId }) => {
  await mockNotebook(context);
  await bootstrap(page, extensionId);
  await page.setViewportSize({ width: 320, height: 667 });
  await page.goto(`chrome-extension://${extensionId}/app.html#/progress`);
  await expect(page.locator('.workload-day')).toHaveCount(7);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // A wide fallback font (what CI runners use) makes min-content widths machine-independent.
  await page.addStyleTag({ content: '* { font-family: "DejaVu Sans", Verdana, sans-serif !important; }' });
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.locator('.workload-chart')).toHaveAttribute('aria-label', /12 reviews/);
});
