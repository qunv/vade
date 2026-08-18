import { expect, test } from './fixtures';
import type { BrowserContext, Page } from '@playwright/test';

type HomeState = {
  due_count: number;
  new_count: number;
  new_available: number;
  introduced_today: number;
  preferences: { new_cards_per_day: number };
  recent: unknown[];
  timezone: string;
};

const mistakes = [
  { domain: 'GRAMMAR', target_key: 'present-perfect', attempts: 4, mistakes: 3, recent_wrong: 2, accuracy: 0.25 },
  { domain: 'LISTENING', target_key: 'dictation:articles', attempts: 3, mistakes: 2, recent_wrong: 1, accuracy: 0.33 },
  { domain: 'SPEAKING', target_key: 'speak:future-plan', attempts: 2, mistakes: 1, recent_wrong: 1, accuracy: 0.5 },
];

const reading = {
  date: '2026-08-18',
  timezone: 'Asia/Bangkok',
  articles: [{ id: 'r1', title: 'A useful current story for English learners', source_name: 'Fixture Daily', recommended_rank: 1 }],
};

async function mockTodayAPI(context: BrowserContext, home: HomeState) {
  await context.route('http://localhost:18081/**', async (route) => {
    const url = new URL(route.request().url());
    let data: unknown;
    if (url.pathname === '/v1/home') data = home;
    else if (url.pathname === '/v1/practice/mistakes') data = { items: mistakes };
    else if (url.pathname === '/v1/reading/today') data = reading;
    else if (url.pathname === '/v1/reviews/due') {
      data = {
        items: [
          { card_id: 'due-1', display_text: 'review', primary_meaning: 'ôn tập', card_type: 'MEANING_RECALL', is_new: false, schedule_version: 1 },
          { card_id: 'due-2', display_text: 'memory', primary_meaning: 'trí nhớ', card_type: 'MEANING_RECALL', is_new: false, schedule_version: 1 },
        ],
      };
    } else data = {};
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data }) });
  });
}

async function bootstrap(page: Page, extensionId: string, activeStudySession: unknown = null) {
  await page.goto(`chrome-extension://${extensionId}/popup.html`);
  await page.evaluate(async ({ activeStudySession }) => {
    await chrome.storage.session.set({
      'auth.access': 'today-e2e-token',
      user: { id: 'today-user', email: 'learner@example.com' },
      ...(activeStudySession ? { activeStudySession } : {}),
    });
    await chrome.storage.local.set({ settings: { apiBaseUrl: 'http://localhost:18081', uiLocale: 'en' } });
  }, { activeStudySession });
}

function home(overrides: Partial<HomeState>): HomeState {
  return {
    due_count: 0,
    new_count: 30,
    new_available: 0,
    introduced_today: 0,
    preferences: { new_cards_per_day: 10 },
    recent: [],
    timezone: 'Asia/Bangkok',
    ...overrides,
  };
}

test('Today makes due reviews the single core action and keeps optional learning below it', async ({ context, page, extensionId }) => {
  await mockTodayAPI(context, home({ due_count: 12, new_available: 5, introduced_today: 3 }));
  await bootstrap(page, extensionId);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`chrome-extension://${extensionId}/app.html#/home`);

  await expect(page.locator('.today-focus')).toHaveAttribute('data-core-mode', 'due');
  await expect(page.getByRole('heading', { name: '12 reviews are ready.' })).toBeVisible();
  await expect(page.locator('.today-commitment')).toContainText('12 reviews · about 6 min');
  await expect(page.locator('.today-focus .primary')).toHaveText('Start reviews');
  await expect(page.locator('.today-focus .secondary')).toHaveCount(0);
  await expect(page.locator('.daily-coach-step').first()).toHaveText('Step 2');

  const coachTop = await page.locator('#daily-coach').evaluate((element) => Math.round(element.getBoundingClientRect().top));
  expect(coachTop).toBeLessThan(812);

  const seeded = await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      chrome.runtime.sendMessage({ type: 'review.session.startDue' }, (response) => {
        if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
        if (!response?.ok) return reject(new Error(response?.error || 'start due failed'));
        resolve();
      });
    });
    return (await chrome.storage.session.get('activeStudySession')).activeStudySession;
  });
  expect(seeded.cards).toHaveLength(2);
  expect(seeded.cards.every((card: { is_new?: boolean }) => card.is_new === false)).toBe(true);
});

test('Today treats new words as optional growth rather than scheduled review', async ({ context, page, extensionId }) => {
  await mockTodayAPI(context, home({ new_available: 5, introduced_today: 2 }));
  await bootstrap(page, extensionId);
  await page.goto(`chrome-extension://${extensionId}/app.html#/home`);

  await expect(page.locator('.today-focus')).toHaveAttribute('data-core-mode', 'new');
  await expect(page.locator('.today-focus .primary')).toHaveText('Learn new words');
  await expect(page.locator('.daily-coach-step')).toHaveCount(0);
  await expect(page.locator('.daily-coach-card')).toHaveCount(2);
  await expect(page.getByRole('heading', { name: 'More practice if you want it' })).toBeVisible();
  await expect(page.locator('.daily-coach-explain > div')).toBeHidden();
});

test('Today gives a real stopping point when scheduled learning is complete', async ({ context, page, extensionId }) => {
  await mockTodayAPI(context, home({ introduced_today: 10 }));
  await bootstrap(page, extensionId);
  await page.goto(`chrome-extension://${extensionId}/app.html#/home`);

  await expect(page.locator('.today-focus')).toHaveAttribute('data-core-mode', 'complete');
  await expect(page.getByRole('heading', { name: "You're done for today." })).toBeVisible();
  await expect(page.getByRole('heading', { name: "That's enough for today" })).toBeVisible();
  await expect(page.locator('.today-focus .primary')).toHaveCount(0);
  await expect(page.locator('.daily-coach-step')).toHaveCount(0);
  await expect(page.locator('.daily-coach-card')).toHaveCount(2);
  await expect(page.getByRole('heading', { name: 'If you want a little more English' })).toBeVisible();
});

test('Today resumes a real in-progress session without creating or resetting one', async ({ context, page, extensionId }) => {
  await mockTodayAPI(context, home({ due_count: 5, new_available: 2 }));
  const activeStudySession = {
    cards: [
      { card_id: 'a' }, { card_id: 'b' }, { card_id: 'c' }, { card_id: 'd' }, { card_id: 'e' },
    ],
    index: 2,
    startedAt: 1000,
    source: 'due',
    dueCount: 5,
    newAvailable: 0,
    stats: { answered: 2, again: 0, hard: 0, good: 2, easy: 0, hintsUsed: 0, newIntroduced: 0, durationMs: 60000 },
  };
  await bootstrap(page, extensionId, activeStudySession);
  await page.goto(`chrome-extension://${extensionId}/app.html#/home`);

  await expect(page.locator('.today-focus')).toHaveAttribute('data-core-mode', 'resume');
  await expect(page.getByRole('heading', { name: 'Continue where you left off.' })).toBeVisible();
  await expect(page.locator('.today-commitment')).toContainText('3 left · about 2 min');
  await expect(page.locator('.today-focus .primary')).toHaveText('Continue session');

  const stored = await page.evaluate(async () => (await chrome.storage.session.get('activeStudySession')).activeStudySession);
  expect(stored.index).toBe(2);
  expect(stored.cards).toHaveLength(5);
});
