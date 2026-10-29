import { chromium, expect, test } from '@playwright/test';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

for (const surface of ['popup', 'app']) {
  test(`${surface} recovers from a loaded worker that predates signup`, async ({}, testInfo) => {
    const extension = await mkdtemp(join(tmpdir(), 'vade-update-test-'));
    await cp(resolve(__dirname, '../extension/chrome'), extension, {
      recursive: true, filter: source => !source.includes('/node_modules') && !source.includes('/tests'),
    });
    const workerPath = join(extension, 'service-worker.js');
    const currentWorker = await readFile(workerPath, 'utf8');
    const oldWorker = currentWorker.replace('    case "auth.signup":\n      return signUp(message.displayName, message.email, message.password);\n', '');
    expect(oldWorker).not.toContain('case "auth.signup"');
    await writeFile(workerPath, oldWorker);
    let signups = 0;
    const server = createServer(async (request, response) => {
      response.setHeader('access-control-allow-origin', '*');
      response.setHeader('access-control-allow-headers', '*');
      response.setHeader('access-control-allow-methods', 'GET,POST,OPTIONS');
      response.setHeader('content-type', 'application/json');
      if (request.method === 'OPTIONS') { response.writeHead(204); response.end(); return; }
      if (request.url === '/v1/auth/signup') signups++;
      response.end(JSON.stringify({ data: request.url === '/v1/auth/signup' ? { user_id: 'fixture-user' } : {} }));
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium', headless: true,
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    try {
      // Command-line loading works without Developer mode on first launch, but
      // Chrome disables unpacked extensions on reload unless it is enabled.
      const manager = await context.newPage();
      await manager.goto('chrome://extensions/');
      await manager.getByRole('button', { name: 'Developer mode', exact: true }).click();
      await expect(manager.getByRole('button', { name: 'Load unpacked', exact: true })).toBeVisible();
      await manager.close();
      const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
      const extensionId = new URL(worker.url()).host;
      const locale = surface === 'popup' ? 'vi' : 'en';
      await worker.evaluate(async ({ origin, locale }) => chrome.storage.local.set({
        settings: { apiBaseUrl: origin, uiLocale: locale, themeMode: 'dark', sourceLanguage: 'en', translationLanguage: 'vi' },
        updateFixture: 'keep-local-data',
      }), { origin, locale });
      const page = await context.newPage();
      const url = `chrome-extension://${extensionId}/${surface === 'popup' ? 'popup.html' : 'app.html#/home'}`;
      await page.setViewportSize({ width: surface === 'popup' ? 419 : 375, height: 812 });
      await page.goto(url);
      const toggle = surface === 'popup' ? '#toggle-auth' : '#app-toggle-auth';
      const form = surface === 'popup' ? '#signin-form' : '#app-signin';
      const name = surface === 'popup' ? '#display-name' : '[name="displayName"]';
      const email = surface === 'popup' ? '#email' : '[name="email"]';
      const password = surface === 'popup' ? '#password' : '[name="password"]';
      await page.locator(toggle).click();
      await page.locator(`${form} ${name}`).fill('Fixture learner');
      await page.locator(`${form} ${email}`).fill('fixture@example.test');
      await page.locator(`${form} ${password}`).fill('UpdateFixture26!');
      // The files are now new, but the already-running worker still has its old handler.
      await writeFile(workerPath, currentWorker);
      await page.locator(`${form} button[type="submit"]`).click();
      const notice = page.locator('#extension-update-notice');
      await expect(notice).toBeVisible();
      await expect(notice.getByRole('button')).toBeFocused();
      await expect(notice).toContainText(locale === 'vi' ? 'Vade vừa được cập nhật' : 'Vade has been updated');
      await expect(page.locator(`${form} ${password}`)).toHaveValue('');
      expect(signups).toBe(0);
      await page.screenshot({ path: testInfo.outputPath('reload-required.png'), fullPage: true });
      await notice.getByRole('button').click({ noWaitAfter: true }).catch(error => {
        // Chrome closes extension pages as part of runtime.reload().
        if (!/Target page, context or browser has been closed/.test(error.message)) throw error;
      });
      const reopened = await context.newPage();
      await expect(async () => {
        await reopened.goto(url);
        await expect(reopened.locator(toggle)).toBeVisible({ timeout: 1000 });
      }).toPass({ intervals: [100, 250, 500], timeout: 10000 });
      await expect(reopened.locator('#extension-update-notice')).toBeHidden();
      const local = await reopened.evaluate(() => chrome.storage.local.get(null));
      expect(local.updateFixture).toBe('keep-local-data');
      expect(local.settings.apiBaseUrl).toBe(origin);
      expect(JSON.stringify(local)).not.toContain('UpdateFixture26!');
      expect(signups).toBe(0);
      await reopened.locator(toggle).click();
      await reopened.locator(`${form} ${name}`).fill('Fixture learner');
      await reopened.locator(`${form} ${email}`).fill('fixture@example.test');
      await reopened.locator(`${form} ${password}`).fill('UpdateFixture26!');
      await reopened.locator(`${form} button[type="submit"]`).click();
      await expect(reopened.locator(surface === 'popup' ? '#message' : '#toast')).toContainText(locale === 'vi' ? 'Đã tạo tài khoản' : 'Account created');
      expect(signups).toBe(1);
    } finally {
      await context.close();
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      await rm(extension, { recursive: true });
    }
  });
}
