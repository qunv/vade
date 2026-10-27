import { expect, test } from './fixtures';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

for (const surface of ['popup', 'app']) {
  for (const locale of ['en', 'vi']) {
    test(`${surface} offers account creation and returns to sign in (${locale})`, async ({ context, page, extensionId }, testInfo) => {
      const submissions: Record<string, string>[] = [];
      let signedIn = false;
      const fixturePassword = 'SignupFixture26!';
      const server = createServer(async (request, response) => {
        response.setHeader('access-control-allow-origin', '*');
        response.setHeader('access-control-allow-headers', '*');
        response.setHeader('access-control-allow-methods', 'GET,POST,OPTIONS');
        response.setHeader('content-type', 'application/json');
        if (request.method === 'OPTIONS') { response.writeHead(204); response.end(); return; }
        let body = '';
        for await (const chunk of request) body += chunk;
        const data = body ? JSON.parse(body) : {};
        if (request.url === '/v1/auth/signup') {
          submissions.push(data);
          if (data.email === 'exists@example.test') {
            response.writeHead(409);
            response.end(JSON.stringify({ error_code: 'AUTH_EMAIL_EXISTS' }));
            return;
          }
          response.end(JSON.stringify({ data: { user_id: 'signup-fixture' } }));
          return;
        }
        if (request.url === '/v1/auth/signin') {
          signedIn = true;
          response.end(JSON.stringify({ data: {
            access_token: 'signup-fixture-access', refresh_token: 'signup-fixture-refresh',
            user: { id: 'signup-fixture', email: data.email },
          } }));
          return;
        }
        response.end(JSON.stringify({ data: {
          items: [], due_count: 0, new_count: 0, new_available: 0, recent: [], preferences: {},
        } }));
      });
      await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
      const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      try {
        const worker = context.serviceWorkers()[0];
        await worker.evaluate(async ({ origin, locale }) => chrome.storage.local.set({ settings: {
          apiBaseUrl: origin, uiLocale: locale, themeMode: locale === 'vi' ? 'dark' : 'light',
          sourceLanguage: 'en', translationLanguage: 'vi',
        } }), { origin, locale });
        if (surface === 'app') await page.setViewportSize({ width: 375, height: 812 });
        await page.goto(`chrome-extension://${extensionId}/${surface === 'app' ? 'app.html#/home' : 'popup.html'}`);
        const toggle = page.locator(surface === 'app' ? '#app-toggle-auth' : '#toggle-auth');
        const form = page.locator(surface === 'app' ? '#app-signin' : '#signin-form');
        const email = form.locator(surface === 'app' ? '[name="email"]' : '#email');
        const password = form.locator(surface === 'app' ? '[name="password"]' : '#password');
        const name = form.locator(surface === 'app' ? '[name="displayName"]' : '#display-name');
        const submit = form.locator('button[type="submit"]');
        const message = page.locator(surface === 'app' ? '#toast' : '#message');
        await expect(toggle).toHaveText(locale === 'vi' ? 'Tạo tài khoản' : 'Create account');
        await password.fill('discard-this-password');
        await toggle.click();
        await expect(name).toBeFocused();
        await expect(password).toHaveValue('');
        await expect(password).toHaveAttribute('autocomplete', 'new-password');
        await name.fill('Người học');
        await email.fill('exists@example.test');
        await password.fill('short');
        await submit.click();
        expect(await password.evaluate((el: HTMLInputElement) => el.validity.tooShort)).toBe(true);
        expect(submissions).toHaveLength(0);
        await password.fill(fixturePassword);
        await page.screenshot({ path: testInfo.outputPath('signup.png'), fullPage: true });
        await submit.click();
        await expect(message).toContainText(locale === 'vi' ? 'Email này đã có tài khoản' : 'email');
        await expect(password).toHaveValue('');
        await expect(name).toBeVisible();
        await email.fill('learner@example.test');
        await password.fill(fixturePassword);
        await submit.click();
        await expect(message).toContainText(locale === 'vi' ? 'Đã tạo tài khoản' : 'Account created');
        await expect(name).toBeHidden();
        await expect(email).toHaveValue('learner@example.test');
        await expect(password).toHaveValue('');
        await expect(password).toHaveAttribute('autocomplete', 'current-password');
        expect(signedIn).toBe(false);
        expect(submissions.at(-1)).toEqual({ display_name: 'Người học', email: 'learner@example.test', password: fixturePassword });
        expect(await page.evaluate(async () => (await chrome.storage.session.get('auth.access'))['auth.access'])).toBeUndefined();
        await password.fill(fixturePassword);
        await submit.click();
        await expect(surface === 'app' ? page.locator('.today-focus') : page.locator('#signed-in-section')).toBeVisible();
        expect(signedIn).toBe(true);
        const stored = await page.evaluate(async () => ({
          local: await chrome.storage.local.get(null), session: await chrome.storage.session.get(null),
        }));
        expect(stored.session['auth.access']).toBe('signup-fixture-access');
        expect(stored.local['auth.access']).toBeUndefined();
        expect(stored.local['auth.refresh']).toBeUndefined();
        expect(JSON.stringify(stored)).not.toContain(fixturePassword);
      } finally {
        await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      }
    });
  }
}
