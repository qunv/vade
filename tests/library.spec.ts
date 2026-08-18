import { expect, test } from './fixtures';
import type { BrowserContext, Page } from '@playwright/test';

type LibraryItem = {
  id: string;
  display_text: string;
  source_language: string;
  translation_language: string;
  item_type: string;
  phonetic?: string;
  primary_meaning: string;
  part_of_speech?: string;
  enrichment_status: string;
  learning_state: string;
  due_at?: string;
  favorite?: boolean;
  tags?: string[];
  lapses?: number;
  scheduled_days?: number;
};

const now = Date.now();
const ITEMS: LibraryItem[] = [
  { id: 'v1', display_text: 'serendipity', source_language: 'en', translation_language: 'vi', item_type: 'WORD', phonetic: '/ˌserənˈdɪpəti/', primary_meaning: 'sự tình cờ may mắn', part_of_speech: 'noun', enrichment_status: 'READY', learning_state: 'NEW', tags: ['reading', 'useful'] },
  { id: 'v2', display_text: 'resilient', source_language: 'en', translation_language: 'vi', item_type: 'WORD', phonetic: '/rɪˈzɪliənt/', primary_meaning: 'kiên cường, có khả năng phục hồi', part_of_speech: 'adjective', enrichment_status: 'READY', learning_state: 'LEARNING', due_at: new Date(now + 24 * 60 * 60 * 1000).toISOString(), favorite: true },
  { id: 'v3', display_text: 'at a crossroads', source_language: 'en', translation_language: 'vi', item_type: 'PHRASE', primary_meaning: 'ở một bước ngoặt quan trọng', enrichment_status: 'READY', learning_state: 'DUE', due_at: new Date(now - 60_000).toISOString() },
  { id: 'v4', display_text: 'ubiquitous', source_language: 'en', translation_language: 'vi', item_type: 'WORD', phonetic: '/juːˈbɪkwɪtəs/', primary_meaning: 'có mặt ở khắp nơi', part_of_speech: 'adjective', enrichment_status: 'READY', learning_state: 'DIFFICULT', due_at: new Date(now + 3 * 24 * 60 * 60 * 1000).toISOString(), lapses: 4 },
  { id: 'v5', display_text: 'gain traction', source_language: 'en', translation_language: 'vi', item_type: 'PHRASE', primary_meaning: 'dần được chú ý hoặc ủng hộ', enrichment_status: 'READY', learning_state: 'MATURE', due_at: new Date(now + 21 * 24 * 60 * 60 * 1000).toISOString(), scheduled_days: 30 },
  { id: 'v6', display_text: 'nuance', source_language: 'en', translation_language: 'vi', item_type: 'WORD', primary_meaning: 'sắc thái tinh tế', part_of_speech: 'noun', enrichment_status: 'READY', learning_state: 'LEARNING', due_at: new Date(now + 5 * 24 * 60 * 60 * 1000).toISOString() },
  { id: 'v7', display_text: 'allocate', source_language: 'en', translation_language: 'vi', item_type: 'WORD', primary_meaning: 'phân bổ', part_of_speech: 'verb', enrichment_status: 'READY', learning_state: 'NEW' },
  { id: 'v8', display_text: 'plausible', source_language: 'en', translation_language: 'vi', item_type: 'WORD', primary_meaning: 'có vẻ hợp lý', part_of_speech: 'adjective', enrichment_status: 'READY', learning_state: 'NEW' },
];

async function bootstrap(page: Page, extensionId: string) {
  await page.goto(`chrome-extension://${extensionId}/popup.html`);
  await page.evaluate(async () => {
    await chrome.storage.session.set({ 'auth.access': 'library-e2e-token', user: { id: 'library-user', email: 'library@example.com' } });
    await chrome.storage.local.set({ settings: { apiBaseUrl: 'http://localhost:18081', uiLocale: 'en' } });
  });
}

function detailFor(item: LibraryItem) {
  return {
    id: item.id,
    item: {
      display_text: item.display_text,
      language: item.source_language,
      item_type: item.item_type,
      pronunciations: item.phonetic ? [{ phonetic: item.phonetic, is_primary: true }] : [],
    },
    translation_language: item.translation_language,
    meanings: [{ id: `m-${item.id}`, meaning_text: item.primary_meaning, part_of_speech: item.part_of_speech || item.item_type.toLowerCase(), selected: true, is_primary: true }],
    contexts: [],
    enrichment: { status: 'READY' },
    favorite: Boolean(item.favorite),
    status: 'ACTIVE',
    version: 1,
    tags: item.tags || [],
    custom_meaning: null,
    personal_note: null,
  };
}

async function mockLibraryAPI(context: BrowserContext, items: LibraryItem[] = ITEMS, libraryRequests: string[] = []) {
  await context.route('http://localhost:18081/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() !== 'GET') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: {} }) });
      return;
    }
    let data: unknown = {};
    if (url.pathname === '/v1/library') {
      libraryRequests.push(url.search);
      const q = (url.searchParams.get('q') || '').toLocaleLowerCase();
      const state = (url.searchParams.get('learning_state') || '').toUpperCase();
      const favorite = url.searchParams.get('favorite') === 'true';
      const sort = url.searchParams.get('sort') || 'recent';
      let filtered = items.filter((item) =>
        (!q || `${item.display_text} ${item.primary_meaning}`.toLocaleLowerCase().includes(q)) &&
        (!state || item.learning_state === state) &&
        (!favorite || item.favorite)
      );
      if (sort === 'alpha') filtered = [...filtered].sort((a, b) => a.display_text.localeCompare(b.display_text));
      if (sort === 'due') filtered = [...filtered].sort((a, b) => Date.parse(a.due_at || '9999-12-31') - Date.parse(b.due_at || '9999-12-31'));
      const cursor = url.searchParams.get('cursor') || '';
      const paged = !q && !state && !favorite && sort === 'recent';
      const pageItems = paged ? (cursor ? filtered.slice(4) : filtered.slice(0, 4)) : filtered;
      data = { items: pageItems, total: filtered.length, limit: 50, offset: 0, next_cursor: paged && !cursor && filtered.length > 4 ? 'page-2' : '' };
    } else if (url.pathname === '/v1/learning-preferences') {
      data = {};
    } else if (url.pathname.startsWith('/v1/vocabulary/')) {
      const id = decodeURIComponent(url.pathname.split('/').pop() || '');
      const item = items.find((candidate) => candidate.id === id);
      data = item ? detailFor(item) : {};
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data }) });
  });
}

test('Library is search-first, learner-readable, and brings vocabulary into the first mobile viewport', async ({ context, page, extensionId }) => {
  await mockLibraryAPI(context);
  await bootstrap(page, extensionId);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`chrome-extension://${extensionId}/app.html#/library`);
  await expect(page.locator('.word-row')).toHaveCount(4);

  const layout = await page.evaluate(() => {
    const first = document.querySelector('.word-row')?.getBoundingClientRect();
    return {
      firstTop: Math.round(first?.top || 0),
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      searchHeight: Math.round(document.querySelector('#library-search')?.getBoundingClientRect().height || 0),
      filtersOpen: Boolean(document.querySelector('.library-more-filters')?.hasAttribute('open')),
    };
  });
  expect(layout.firstTop).toBeLessThanOrEqual(360);
  expect(layout.overflow).toBe(false);
  expect(layout.searchHeight).toBeGreaterThanOrEqual(48);
  expect(layout.filtersOpen).toBe(false);

  const firstRow = page.locator('.word-row').filter({ hasText: 'serendipity' });
  await expect(firstRow).toContainText('sự tình cờ may mắn');
  await expect(firstRow).toContainText('Not studied');
  await expect(firstRow).not.toContainText('EN → VI');
  await expect(firstRow).not.toContainText('reading');
  const typeSizes = await firstRow.evaluate((row) => ({
    word: Number.parseFloat(getComputedStyle(row.querySelector('.word-title')!).fontSize),
    meaning: Number.parseFloat(getComputedStyle(row.querySelector('.word-meaning')!).fontSize),
  }));
  expect(typeSizes.word).toBeGreaterThanOrEqual(16);
  expect(typeSizes.meaning).toBeGreaterThanOrEqual(15);

  await page.getByRole('button', { name: 'Load more' }).click();
  await expect(page.locator('.word-row')).toHaveCount(8);
  await expect(page.locator('.word-row').filter({ hasText: 'resilient' })).toContainText(/next review/i);
  await expect(page.locator('.word-row').filter({ hasText: 'at a crossroads' })).toContainText(/due now/i);
  await expect(page.locator('.word-row').filter({ hasText: 'ubiquitous' })).toContainText('Needs attention');
  await expect(page.locator('.word-row').filter({ hasText: 'gain traction' })).toContainText('Long-term');
});

test('Library route preserves query/filter/sort and loaded pages across Detail → Back', async ({ context, page, extensionId }) => {
  const requests: string[] = [];
  await mockLibraryAPI(context, ITEMS, requests);
  await bootstrap(page, extensionId);
  await page.goto(`chrome-extension://${extensionId}/app.html#/library`);
  await expect(page.locator('.word-row')).toHaveCount(4);

  await page.locator('#library-search').fill('resilient');
  await expect(page).toHaveURL(/#\/library\?q=resilient$/);
  await expect(page.locator('.word-row')).toHaveCount(1);
  await page.locator('#library-search-clear').click();
  await expect(page).toHaveURL(/#\/library$/);
  await expect(page.locator('.word-row')).toHaveCount(4);

  await page.locator('.library-more-filters > summary').click();
  await page.locator('[data-library-filter="difficult"]').click();
  await expect(page).toHaveURL(/state=difficult/);
  await page.locator('#library-sort').selectOption('alpha');
  await expect(page).toHaveURL(/state=difficult&sort=alpha/);
  await page.reload();
  await expect(page.locator('[data-library-filter="difficult"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#library-sort')).toHaveValue('alpha');

  await page.goto(`chrome-extension://${extensionId}/app.html#/library`);
  await expect(page.locator('.word-row')).toHaveCount(4);
  await page.getByRole('button', { name: 'Load more' }).click();
  await expect(page.locator('.word-row')).toHaveCount(8);
  const requestsBeforeDetail = requests.length;
  const last = page.locator('.word-row').filter({ hasText: 'plausible' });
  await last.scrollIntoViewIfNeeded();
  await last.click();
  await expect(page.getByRole('heading', { name: 'plausible', exact: true })).toBeVisible();
  await page.locator('#detail-back').click();
  await expect(page).toHaveURL(/#\/library$/);
  await expect(page.locator('.word-row')).toHaveCount(8);
  expect(requests.length).toBe(requestsBeforeDetail);
});

test('Library search has an explicit clear action and the true empty state points to Reading, not topic discovery', async ({ context, page, extensionId }) => {
  await mockLibraryAPI(context, []);
  await bootstrap(page, extensionId);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`chrome-extension://${extensionId}/app.html#/library`);
  await expect(page.getByRole('heading', { name: 'No saved vocabulary yet' })).toBeVisible();
  const reading = page.getByRole('link', { name: 'Open Today’s Reading' });
  await expect(reading).toHaveAttribute('href', '#/reading');
  await expect(page.locator('[href^="#/library/topics"], .library-topic-callout')).toHaveCount(0);
  await expect(page.locator('.library-empty')).toContainText('Save useful English as you encounter it');
});
