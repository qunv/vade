import { expect, test } from './fixtures';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

let fixtureServer: Server;
let fixtureOrigin = '';

test.beforeAll(async () => {
  fixtureServer = createServer((request, response) => {
    if (request.url?.startsWith('/v1/reading/today')) {
      setTimeout(() => {
        response.writeHead(200, {
          'content-type': 'application/json; charset=utf-8',
          'access-control-allow-origin': '*',
        });
        response.end(JSON.stringify({ data: {
          date: '2026-08-18', timezone: 'UTC', publisher: 'Fixture',
          generated_at: '2026-08-18T14:00:00Z', fetched_at: '2026-08-18T14:00:00Z',
          stale: false, recent_fallback: false, sources: [], events: [], topics: [], articles: [],
        } }));
      }, 2400);
      return;
    }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(`<!doctype html>
      <html>
        <body>
          <button id="before">Before</button>
          <p id="source">This article contains resilient language for testing.</p>
          <button id="after">After</button>
          <script>
            document.addEventListener('pointerdown', (event) => event.stopImmediatePropagation(), true);
            document.addEventListener('click', (event) => event.stopImmediatePropagation(), true);
          </script>
        </body>
      </html>`);
  });
  await new Promise<void>((resolve) => fixtureServer.listen(0, '127.0.0.1', resolve));
  const address = fixtureServer.address() as AddressInfo;
  fixtureOrigin = `http://127.0.0.1:${address.port}`;
});

test.afterAll(async () => {
  await new Promise<void>((resolve, reject) => fixtureServer.close((error) => error ? reject(error) : resolve()));
});

test('Today’s Reading turns a cold request into an honest preparation experience', async ({ context, page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/popup.html`);
  await page.evaluate(async (apiBaseUrl) => {
    await chrome.storage.session.set({
      'auth.access': 'qa-reading-access',
      user: { id: 'qa-reading-user', email: 'reader@example.com' },
    });
    await new Promise<void>((resolve, reject) => {
      chrome.runtime.sendMessage({ type: 'settings.save', settings: { apiBaseUrl } }, (response) => {
        if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
        if (!response?.ok) return reject(new Error(response?.error || 'settings save failed'));
        resolve();
      });
    });
  }, fixtureOrigin);

  const reading = await context.newPage();
  const runtimeErrors: string[] = [];
  reading.on('pageerror', (error) => runtimeErrors.push(error.message));
  reading.on('console', (message) => {
    if (message.type() === 'error') runtimeErrors.push(message.text());
  });
  await reading.goto(`chrome-extension://${extensionId}/app.html#/reading`);

  await expect(reading.locator('[data-route-loading="reading"]')).toBeVisible();
  await expect(reading.getByRole('heading', { name: 'Building your reading map' })).toBeVisible();
  await expect(reading.locator('#reading-prep-phase')).toHaveText('Preparing your reading');
  await expect.poll(async () => reading.locator('#reading-prep-phase').textContent(), { timeout: 2200 }).toBe('Still preparing your reading');

  await expect(reading.getByRole('heading', { name: 'Today’s Reading' })).toBeVisible({ timeout: 5000 });
  await expect(reading.locator('[data-route-loading="reading"]')).toHaveCount(0);
  expect(runtimeErrors).toEqual([]);
  await reading.close();
});

test('signed-out popup keeps sync state relevant and discards unsaved browser settings', async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/popup.html`);

  await expect(page.locator('.sync-bar')).toBeHidden();

  await page.locator('#open-settings').click();
  const savedApiUrl = await page.locator('#api-base-url').inputValue();
  await page.locator('#connection-settings > summary').click();
  await page.locator('#api-base-url').fill('http://localhost:19999');
  await page.locator('#close-settings').click();
  await page.locator('#open-settings').click();

  await expect(page.locator('#api-base-url')).toHaveValue(savedApiUrl);
});

test('signed-out app and review surfaces stay within a narrow viewport without runtime errors', async ({ context, extensionId }) => {
  for (const relativeUrl of ['app.html#/grammar', 'review.html']) {
    const page = await context.newPage();
    const runtimeErrors: string[] = [];
    page.on('pageerror', (error) => runtimeErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') runtimeErrors.push(message.text());
    });
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`chrome-extension://${extensionId}/${relativeUrl}`);
    await page.waitForTimeout(300);

    const dimensions = await page.evaluate(() => ({
      viewport: window.innerWidth,
      content: document.documentElement.scrollWidth,
    }));
    expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
    expect(runtimeErrors).toEqual([]);
    await page.close();
  }
});

test('Smart Capture survives host pages that swallow document events and dismisses on outside click', async ({ context, page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/popup.html`);
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      chrome.runtime.sendMessage({ type: 'settings.save', settings: { smartCaptureEnabled: true } }, (response) => {
        if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
        if (!response?.ok) return reject(new Error(response?.error || 'settings save failed'));
        resolve();
      });
    });
  });

  const article = await context.newPage();
  const runtimeErrors: string[] = [];
  article.on('pageerror', (error) => runtimeErrors.push(error.message));
  article.on('console', (message) => {
    if (message.type() === 'error') runtimeErrors.push(message.text());
  });
  await article.goto(fixtureOrigin);
  await article.waitForTimeout(250);
  await article.locator('#before').focus();
  await article.evaluate(() => {
    const paragraph = document.querySelector('#source')!;
    const node = paragraph.firstChild!;
    const text = node.textContent || '';
    const start = text.indexOf('resilient');
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, start + 'resilient'.length);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    paragraph.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, composed: true }));
  });

  await expect.poll(async () => article.evaluate(() => {
    const host = document.querySelector('#vade-smart-capture-host') as HTMLElement | null;
    const term = host?.shadowRoot?.querySelector('.term')?.textContent || '';
    return !host?.hidden && term;
  })).toBe('resilient');
  await expect(article.locator('#before')).toBeFocused();

  await article.mouse.click(2, 2);
  await expect.poll(async () => article.evaluate(() => {
    const host = document.querySelector('#vade-smart-capture-host') as HTMLElement | null;
    return Boolean(host?.hidden && getComputedStyle(host).display === 'none' && host.getBoundingClientRect().width === 0);
  })).toBe(true);
  expect(runtimeErrors).toEqual([]);
  await article.close();
});

test('Smart Capture moves keyboard selection focus into the dialog and Escape restores it', async ({ context, page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/popup.html`);
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      chrome.runtime.sendMessage({ type: 'settings.save', settings: { smartCaptureEnabled: true } }, (response) => {
        if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
        if (!response?.ok) return reject(new Error(response?.error || 'settings save failed'));
        resolve();
      });
    });
  });

  const article = await context.newPage();
  await article.goto(fixtureOrigin);
  await article.waitForTimeout(250);
  await article.locator('#before').focus();
  await article.evaluate(() => {
    const paragraph = document.querySelector('#source')!;
    const node = paragraph.firstChild!;
    const text = node.textContent || '';
    const start = text.indexOf('resilient');
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, start + 'resilient'.length);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new KeyboardEvent('keyup', {
      key: 'ArrowRight',
      shiftKey: true,
      bubbles: true,
      composed: true,
    }));
  });

  await expect.poll(async () => article.evaluate(() => {
    const host = document.querySelector('#vade-smart-capture-host') as HTMLElement | null;
    const shell = host?.shadowRoot?.querySelector('.shell');
    return {
      visible: Boolean(host && !host.hidden),
      hostFocused: document.activeElement === host,
      dialogFocused: host?.shadowRoot?.activeElement === shell,
    };
  })).toEqual({ visible: true, hostFocused: true, dialogFocused: true });

  await article.keyboard.press('Escape');
  await expect.poll(async () => article.evaluate(() => {
    const host = document.querySelector('#vade-smart-capture-host') as HTMLElement | null;
    return Boolean(host?.hidden && document.activeElement?.id === 'before');
  })).toBe(true);
  await article.close();
});
