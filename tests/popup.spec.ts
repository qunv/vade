import { chromium, expect, test } from '@playwright/test';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

// Playwright does not expose toolbar popup targets as context pages. Puppeteer
// can attach without applying a tab viewport that masks Chrome's autosizing.
const puppeteer = createRequire(resolve(__dirname, '../extension/chrome/package.json'))('puppeteer-core');

for (const [themeMode, uiLocale] of [['light', 'en'], ['dark', 'vi']]) {
  test(`toolbar popup sizes itself before opening settings (${themeMode}, ${uiLocale})`, async ({}, testInfo) => {
    const browser = await puppeteer.launch({
      executablePath: process.env.CHROME_BIN || chromium.executablePath(),
      headless: true,
      defaultViewport: null,
      enableExtensions: [resolve(__dirname, '../extension/chrome')],
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--window-size=1280,900'],
    });
    try {
      const workerTarget = await browser.waitForTarget(target => target.type() === 'service_worker');
      const worker = await workerTarget.worker();
      await worker.evaluate(async ({ themeMode, uiLocale }) => {
        await chrome.storage.local.set({ settings: {
          apiBaseUrl: 'http://127.0.0.1:65534', themeMode, uiLocale,
          sourceLanguage: 'en', translationLanguage: 'vi',
        } });
      }, { themeMode, uiLocale });
      const popupOpened = browser.waitForTarget(target => target.url().endsWith('/popup.html'));
      await worker.evaluate(() => chrome.action.openPopup());
      const popup = await (await popupOpened).asPage();
      await popup.waitForSelector('#signin-form', { visible: true });
      await popup.waitForFunction(({ themeMode, uiLocale }) =>
        document.documentElement.dataset.theme === themeMode && document.documentElement.lang === uiLocale,
      {}, { themeMode, uiLocale });
      await expect.poll(() => popup.evaluate(() => document.documentElement.getBoundingClientRect().width)).toBe(404);
      expect(await popup.evaluate(() => innerWidth)).toBeGreaterThanOrEqual(404);
      expect(await popup.evaluate(() => innerWidth)).toBeLessThanOrEqual(419);
      expect(await popup.$eval('.auth-card', el => el.getBoundingClientRect().width)).toBeGreaterThan(350);
      expect(await popup.$eval('#email', el => el.getBoundingClientRect().width)).toBeGreaterThan(300);
      expect(await popup.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(await popup.$eval('.top-actions', el => el.getBoundingClientRect().right)).toBeLessThanOrEqual(404);
      await popup.waitForFunction(() => document.querySelector('#toggle-auth').getBoundingClientRect().bottom <= innerHeight);
      await popup.screenshot({ path: testInfo.outputPath('toolbar-signin.png') });
      await popup.click('#toggle-auth');
      await popup.waitForSelector('#display-name', { visible: true });
      expect(await popup.evaluate(() => document.documentElement.getBoundingClientRect().width)).toBe(404);
      expect(await popup.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(await popup.$eval('#auth-submit', el => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(await popup.evaluate(() => innerHeight));
      await popup.screenshot({ path: testInfo.outputPath('toolbar-signup.png') });
      await popup.click('#open-settings');
      await popup.waitForSelector('#settings-panel', { visible: true });
      // Chrome may reserve an extra scrollbar gutter for the taller settings view.
      expect(await popup.evaluate(() => document.documentElement.getBoundingClientRect().width)).toBe(404);
      expect(await popup.evaluate(() => innerWidth)).toBeLessThanOrEqual(419);
      expect(await popup.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(await popup.$eval('#api-base-url', el => el.checkVisibility())).toBe(false);
      expect(await popup.$eval('#source-language', el => el.getClientRects().length)).toBeGreaterThan(0);
      expect(await popup.$eval('#translation-language', el => el.getClientRects().length)).toBeGreaterThan(0);
      await popup.screenshot({ path: testInfo.outputPath('toolbar-settings.png') });
      await popup.click('#settings-form button[type="submit"]');
      await popup.waitForFunction(expected => document.querySelector('#message')?.textContent === expected, {}, uiLocale === 'vi' ? 'Đã lưu cài đặt' : 'Settings saved');
      expect(await worker.evaluate(async () => (await chrome.storage.local.get('settings')).settings.apiBaseUrl)).toBe('http://127.0.0.1:65534');
      await popup.click('#connection-settings > summary');
      await popup.waitForSelector('#api-base-url', { visible: true });
      expect(await popup.$eval('#api-base-url', el => el.checkVisibility())).toBe(true);
      expect(await popup.$eval('#api-base-url', el => el.value)).toBe('http://127.0.0.1:65534');
      expect(await popup.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await popup.screenshot({ path: testInfo.outputPath('toolbar-settings-advanced.png') });
    } finally {
      await browser.close();
    }
  });
}
