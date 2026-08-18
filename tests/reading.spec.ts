import { expect, test } from './fixtures';
import type { BrowserContext, Page } from '@playwright/test';

const expressions = (prefix: string) => [
  { id: `${prefix}-e1`, text: 'gain traction', meaning: 'ngày càng được chú ý', meaning_language: 'vi', kind: 'COLLOCATION', cefr_level: 'B2' },
  { id: `${prefix}-e2`, text: 'at a crossroads', meaning: 'ở bước ngoặt', meaning_language: 'vi', kind: 'PHRASE', cefr_level: 'C1' },
  { id: `${prefix}-e3`, text: 'a sharp slowdown', meaning: 'sự chậm lại mạnh', meaning_language: 'vi', kind: 'PHRASE', cefr_level: 'C1' },
  { id: `${prefix}-e4`, text: 'long-term outlook', meaning: 'triển vọng dài hạn', meaning_language: 'vi', kind: 'PHRASE', cefr_level: 'B2' },
];

const articles = [
  {
    id: 'a1', title: 'AI spending reshapes the next phase of the chip market', topic: 'Technology', topics: ['Technology'], topic_ids: ['topic-tech'],
    recommended_rank: 1, english_score: 9, news_score: 9, difficulty: 'C1', reading_minutes: 6, publisher: 'Reuters', published_at: '2026-08-18T10:00:00Z',
    summary: 'Chip investment is shifting as companies balance new AI demand with the cost of expanding capacity.', url: 'https://example.test/a1', expressions: expressions('a1'), capabilities: ['local-learning-analysis'],
  },
  {
    id: 'a2', title: 'Investors reassess rate cuts after fresh inflation data', topic: 'Markets', topics: ['Markets'], topic_ids: ['topic-markets'],
    recommended_rank: 2, english_score: 8, news_score: 9, difficulty: 'B2', reading_minutes: 5, publisher: 'CNBC', published_at: '2026-08-18T09:30:00Z',
    summary: 'Markets adjusted expectations after a new inflation report changed the outlook for interest rates.', url: 'https://example.test/a2', expressions: expressions('a2'), capabilities: ['local-learning-analysis'],
  },
  {
    id: 'a3', title: 'Cities test new rules for autonomous delivery services', topic: 'Technology', topics: ['Technology'], topic_ids: ['topic-tech'],
    recommended_rank: 4, english_score: 8, news_score: 7, difficulty: 'B2', reading_minutes: 4, publisher: 'BBC', published_at: '2026-08-18T08:00:00Z',
    summary: 'Local governments are testing practical rules for delivery robots as the technology becomes more common.', url: 'https://example.test/a3', expressions: expressions('a3').slice(0, 2), capabilities: ['local-learning-analysis'],
  },
  {
    id: 'a4', title: 'Workplace flexibility becomes a bargaining issue', topic: 'Work & life', topics: ['Work & life'], topic_ids: ['topic-work'],
    recommended_rank: 5, english_score: 7, news_score: 6, difficulty: 'B2', reading_minutes: 5, publisher: 'AP', published_at: '2026-08-18T07:00:00Z',
    summary: 'Flexible work policies are becoming a more visible part of negotiations between employers and workers.', url: 'https://example.test/a4', expressions: expressions('a4').slice(0, 2), capabilities: ['local-learning-analysis'],
  },
];

const topics = [
  { id: 'topic-tech', label: 'Technology', rank: 1, article_ids: ['a1', 'a3'], article_count: 2, event_count: 2, source_count: 2, expression_count: 6 },
  { id: 'topic-markets', label: 'Markets', rank: 2, article_ids: ['a2'], article_count: 1, event_count: 1, source_count: 1, expression_count: 4 },
  { id: 'topic-work', label: 'Work & life', rank: 3, article_ids: ['a4'], article_count: 1, event_count: 1, source_count: 1, expression_count: 2 },
];

async function mockReadingAPI(context: BrowserContext) {
  await context.route('http://localhost:18081/**', async (route) => {
    const url = new URL(route.request().url());
    const data = url.pathname === '/v1/reading/today'
      ? { date: '2026-08-18', timezone: 'Asia/Bangkok', generated_at: '2026-08-18T15:00:00Z', articles, topics, stale: false, recent_fallback: false }
      : {};
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data }) });
  });
  await context.route('https://example.test/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Fixture article</title><main>Fixture article</main>' });
  });
}

async function bootstrap(page: Page, extensionId: string) {
  await page.goto(`chrome-extension://${extensionId}/popup.html`);
  await page.evaluate(async () => {
    await chrome.storage.session.set({ 'auth.access': 'reading-e2e-token', user: { id: 'reading-user', email: 'reader@example.com' } });
    await chrome.storage.local.set({ settings: { apiBaseUrl: 'http://localhost:18081', uiLocale: 'en' } });
  });
}

async function openReading(page: Page, extensionId: string) {
  await page.goto(`chrome-extension://${extensionId}/app.html#/reading`);
  await expect(page.locator('.reading-feature-card')).toBeVisible();
}

test('Today’s Reading puts one recommended decision in the first mobile viewport', async ({ context, page, extensionId }) => {
  await mockReadingAPI(context);
  await bootstrap(page, extensionId);
  await page.setViewportSize({ width: 375, height: 812 });
  await openReading(page, extensionId);

  await expect(page.getByRole('heading', { name: 'Today’s Reading' })).toBeVisible();
  await expect(page.locator('.reading-head-context')).toContainText('~6 min recommended read');
  await expect(page.getByText('Rich in useful phrasing', { exact: true })).toBeVisible();
  await expect(page.getByText('English 9/10', { exact: true })).toHaveCount(0);
  await expect(page.getByText('News 9/10', { exact: true })).toHaveCount(0);
  await expect(page.locator('.reading-topic-filter')).toHaveCount(0);
  await expect(page.locator('.reading-live-topics')).toHaveCount(1);

  const layout = await page.evaluate(() => {
    const feature = document.querySelector('.reading-feature-card')!.getBoundingClientRect();
    const start = document.querySelector('.reading-start-primary-head')!.getBoundingClientRect();
    const explore = document.querySelector('.reading-live-topics')!.getBoundingClientRect();
    const read = document.querySelector('.reading-feature-card [data-reading-open]')!.getBoundingClientRect();
    return {
      featureTop: Math.round(feature.top), startTop: Math.round(start.top), exploreTop: Math.round(explore.top),
      readTop: Math.round(read.top), overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    };
  });
  expect(layout.startTop).toBeLessThan(layout.featureTop);
  expect(layout.featureTop).toBeLessThan(812);
  expect(layout.readTop).toBeLessThan(812);
  expect(layout.exploreTop).toBeGreaterThan(layout.featureTop);
  expect(layout.overflow).toBe(false);
});

test('topic exploration keeps a best place to start instead of falling back to a flat list', async ({ context, page, extensionId }) => {
  await mockReadingAPI(context);
  await bootstrap(page, extensionId);
  await openReading(page, extensionId);

  await page.locator('[data-reading-topic="topic-tech"]').click();
  await expect(page.getByText('Best in Technology', { exact: true })).toBeVisible();
  await expect(page.locator('.reading-feature-card')).toHaveAttribute('data-reading-article', 'a1');
  await expect(page.locator('.reading-feature-card .reading-rank')).toHaveText('Best in this topic');
  await expect(page.locator('.reading-row[data-reading-article="a1"]')).toHaveCount(0);
  await expect(page.locator('[data-reading-topic="topic-tech"]')).toHaveAttribute('aria-pressed', 'true');
});

test('opening an article is honest about state and completion requires learner confirmation', async ({ context, page, extensionId }) => {
  await mockReadingAPI(context);
  await bootstrap(page, extensionId);
  await openReading(page, extensionId);

  const articlePagePromise = context.waitForEvent('page');
  await page.locator('.reading-feature-card [data-reading-open]').click();
  const articlePage = await articlePagePromise;
  await articlePage.waitForLoadState('domcontentloaded');
  await articlePage.close();

  const status = page.locator('.reading-feature-card [data-reading-status]');
  await expect(status.getByText('Opened', { exact: true })).toBeVisible();
  await expect(status.getByRole('button', { name: 'Mark as read' })).toBeVisible();
  await expect(status.getByText('Read', { exact: true })).toHaveCount(0);
  await expect(page.locator('[data-reading-stop-for="a1"]')).toBeHidden();

  await status.getByRole('button', { name: 'Mark as read' }).click();
  await expect(status.getByText('Read', { exact: true })).toBeVisible();
  await expect(status.getByRole('button', { name: 'Mark as read' })).toHaveCount(0);
  await expect(page.locator('[data-reading-stop-for="a1"]')).toBeVisible();
  await expect(page.getByText('That’s enough for today', { exact: true })).toBeVisible();
});

test('useful expressions stay a post-reading reflection with contained keyboard focus', async ({ context, page, extensionId }) => {
  await mockReadingAPI(context);
  await bootstrap(page, extensionId);
  await page.setViewportSize({ width: 375, height: 812 });
  await openReading(page, extensionId);

  const launcher = page.locator('.reading-feature-card [data-reading-expressions-open]');
  await expect(page.getByText('Notice while reading', { exact: true })).toBeVisible();
  await expect(launcher).toContainText('4 expressions to notice');
  await launcher.click();

  const drawer = page.locator('[data-reading-expression-drawer]');
  await expect(drawer).toBeVisible();
  await expect(page.getByText('After reading', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What was worth keeping?' })).toBeVisible();
  await expect(page.getByText('Choose expressions that became clearer or felt useful while you were reading.')).toBeVisible();
  await expect(page.locator('#reading-expression-drawer-title')).toBeFocused();

  await page.keyboard.press('Shift+Tab');
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest('[data-reading-expression-drawer]')))).toBe(true);
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest('[data-reading-expression-drawer]')))).toBe(true);

  const mobile = await page.evaluate(() => ({
    closeHeight: Math.round(document.querySelector('[data-reading-expression-close]')!.getBoundingClientRect().height),
    expressionSize: Number.parseFloat(getComputedStyle(document.querySelector('.reading-expression strong')!).fontSize),
    meaningSize: Number.parseFloat(getComputedStyle(document.querySelector('.reading-expression-meaning')!).fontSize),
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  }));
  expect(mobile.closeHeight).toBeGreaterThanOrEqual(44);
  expect(mobile.expressionSize).toBeGreaterThanOrEqual(15);
  expect(mobile.meaningSize).toBeGreaterThanOrEqual(14);
  expect(mobile.overflow).toBe(false);

  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(launcher).toBeFocused();
});
