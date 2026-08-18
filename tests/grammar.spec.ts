import { expect, test } from './fixtures';
import type { BrowserContext, Page } from '@playwright/test';

type Mistake = { domain: string; target_key: string; attempts: number; mistakes: number; recent_wrong: number; accuracy?: number };

async function mockGrammarAPI(context: BrowserContext, grammarMistakes: Mistake[] = [], writingMistakes: Mistake[] = [], recordedBodies: unknown[] = []) {
  await context.route('http://localhost:18081/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() !== 'GET') {
      const body = request.postDataJSON?.();
      if (body) recordedBodies.push(body);
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: {} }) });
      return;
    }
    let data: unknown = {};
    if (url.pathname === '/v1/practice/mistakes') {
      data = { items: url.searchParams.get('domain') === 'WRITING' ? writingMistakes : grammarMistakes };
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data }) });
  });
}

async function bootstrap(page: Page, extensionId: string) {
  await page.goto(`chrome-extension://${extensionId}/popup.html`);
  await page.evaluate(async () => {
    await chrome.storage.session.set({ 'auth.access': 'grammar-e2e-token', user: { id: 'grammar-user', email: 'grammar@example.com' } });
    await chrome.storage.local.set({ settings: { apiBaseUrl: 'http://localhost:18081', uiLocale: 'en' } });
    await chrome.storage.local.remove('grammar.journey');
  });
}

test('Grammar turns mistake evidence into a resumable lesson, real quick check, and finite contextual practice', async ({ context, page, extensionId }) => {
  const recordedBodies: unknown[] = [];
  await mockGrammarAPI(context, [
    { domain: 'GRAMMAR', target_key: 'present-perfect', attempts: 4, mistakes: 3, recent_wrong: 2, accuracy: 0.25 },
  ], [], recordedBodies);
  await bootstrap(page, extensionId);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`chrome-extension://${extensionId}/app.html#/grammar`);

  await expect(page.locator('.grammar-start-card')).toHaveAttribute('data-grammar-start-mode', 'recover');
  await expect(page.locator('.grammar-start-topic')).toContainText('Present perfect');
  await expect(page.getByRole('link', { name: 'Review the distinction' })).toBeVisible();
  const startMetrics = await page.locator('.grammar-start-card').evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return { bottom: Math.round(rect.bottom), borderBottomWidth: style.borderBottomWidth };
  });
  const browseTop = await page.locator('.grammar-index').evaluate((element) => Math.round(element.getBoundingClientRect().top));
  expect(startMetrics.bottom).toBeLessThan(812);
  expect(browseTop - startMetrics.bottom).toBeGreaterThanOrEqual(20);
  expect(startMetrics.borderBottomWidth).toBe('0px');
  await expect(page.locator('.grammar-search-disclosure')).not.toHaveAttribute('open', '');

  // Guard the tablet breakpoint that previously made card borders read like underlines.
  await page.setViewportSize({ width: 854, height: 768 });
  const responsiveSeparation = await page.evaluate(() => {
    const card = document.querySelector('.grammar-start-card');
    const topic = document.querySelector('.grammar-start-topic');
    const index = document.querySelector('.grammar-index');
    const tabs = document.querySelector('.grammar-mode-tabs');
    if (!card || !topic || !index || !tabs) return null;
    const cardRect = card.getBoundingClientRect();
    return {
      gap: Math.round(index.getBoundingClientRect().top - cardRect.bottom),
      cardBottomBorder: getComputedStyle(card).borderBottomWidth,
      topicTopBorder: getComputedStyle(topic).borderTopWidth,
      tabsBottomBorder: getComputedStyle(tabs).borderBottomWidth,
    };
  });
  expect(responsiveSeparation).toEqual({ gap: 24, cardBottomBorder: '0px', topicTopBorder: '0px', tabsBottomBorder: '0px' });

  await page.getByRole('link', { name: 'Review the distinction' }).click();
  await expect(page).toHaveURL(/#\/grammar\/present-perfect$/);
  await expect(page.getByRole('heading', { name: 'Present perfect', exact: true })).toBeVisible();
  await expect(page.locator('.grammar-deepen')).not.toHaveAttribute('open', '');
  await expect(page.locator('.grammar-lesson-stop')).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Present perfect', exact: true })).toBeVisible();
  const journey = await page.evaluate(async () => (await chrome.storage.local.get('grammar.journey'))['grammar.journey']);
  expect(journey.lastTopicId).toBe('present-perfect');

  await page.locator('#grammar-quick-answer').fill('have known');
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.locator('.grammar-quick-feedback.correct')).toContainText('have known');
  await expect(page.getByRole('heading', { name: 'Keep one distinction and stop here if you want' })).toBeVisible();
  await expect(page.locator('.grammar-lesson-stop')).toContainText('This is enough for one learning pass');
  await expect(page.getByRole('link', { name: 'Practice this' })).toBeVisible();
  expect(JSON.stringify(recordedBodies)).not.toContain('have known');

  await page.getByRole('link', { name: 'Practice this' }).click();
  await expect(page).toHaveURL(/#\/grammar\/present-perfect\?tab=practice$/);
  await expect(page.getByRole('heading', { name: 'Practice Present perfect in context' })).toBeVisible();
  await expect(page.locator('.grammar-practice-session')).toContainText('Question 1 of 2');
  await page.getByRole('button', { name: 'saw', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Review the lesson' })).toHaveAttribute('href', '#/grammar/present-perfect');
  await page.getByRole('button', { name: /Next question/ }).click();
  await page.getByRole('button', { name: 'have known', exact: true }).click();
  await page.getByRole('button', { name: /Finish practice/ }).click();
  await expect(page.getByRole('heading', { name: 'That is enough practice for this lesson' })).toBeVisible();
});

test('Grammar normalizes legacy practice targets instead of leaking raw slugs or breaking Review lesson', async ({ context, page, extensionId }) => {
  await mockGrammarAPI(context,
    [{ domain: 'GRAMMAR', target_key: 'passive-present', attempts: 5, mistakes: 5, recent_wrong: 5, accuracy: 0 }],
    [{ domain: 'WRITING', target_key: 'transform:passive-past', attempts: 5, mistakes: 5, recent_wrong: 5, accuracy: 0 }],
  );
  await bootstrap(page, extensionId);

  await page.goto(`chrome-extension://${extensionId}/app.html#/grammar?tab=practice`);
  await expect(page.locator('.grammar-practice-context > span')).toHaveText('Passive voice');
  await expect(page.locator('.grammar-practice-context')).not.toContainText('PASSIVE-PRESENT');
  await page.locator('.grammar-practice-choice').first().click();
  await expect(page.getByRole('link', { name: 'Review the lesson' })).toHaveAttribute('href', '#/grammar/passive-basics');
  await page.getByRole('link', { name: 'Review the lesson' }).click();
  await expect(page).toHaveURL(/#\/grammar\/passive-basics$/);
  await expect(page.getByRole('heading', { name: 'Passive voice' })).toBeVisible();

  await page.goto(`chrome-extension://${extensionId}/app.html#/grammar?tab=produce`);
  await expect(page.locator('.grammar-practice-context > span')).toHaveText('Passive across tenses');
  await expect(page.locator('.grammar-practice-context')).not.toContainText('PASSIVE-PAST');
});

test('Grammar group mental model stays available without blocking the first topic on mobile', async ({ context, page, extensionId }) => {
  await mockGrammarAPI(context);
  await bootstrap(page, extensionId);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`chrome-extension://${extensionId}/app.html#/grammar/group/tenses-time`);

  await expect(page.getByRole('heading', { name: 'Tenses & time' })).toBeVisible();
  await expect(page.locator('.grammar-guide-details')).not.toHaveAttribute('open', '');
  await expect(page.locator('.grammar-subgroup').first()).toHaveAttribute('open', '');
  const firstTopicTop = await page.locator('[data-grammar-topic="present-simple"]').evaluate((element) => Math.round(element.getBoundingClientRect().top));
  expect(firstTopicTop).toBeLessThan(812);
  const dimensions = await page.evaluate(() => ({ viewport: window.innerWidth, content: document.documentElement.scrollWidth }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
  const topicDecoration = await page.locator('[data-grammar-topic="present-simple"]').evaluate((element) => ({
    anchor: getComputedStyle(element).textDecorationLine,
    title: getComputedStyle(element.querySelector('strong')!).textDecorationLine,
    copy: getComputedStyle(element.querySelector('p')!).textDecorationLine,
  }));
  expect(topicDecoration).toEqual({ anchor: 'none', title: 'none', copy: 'none' });

  await page.locator('.grammar-guide-details > summary').click();
  await expect(page.locator('.grammar-guide-details')).toHaveAttribute('open', '');
  await expect(page.locator('.grammar-guide-grid code')).toContainText(['V1 / V-s(es)', 'am/is/are + V-ing', 'have/has + V3', 'have/has been + V-ing']);
});
