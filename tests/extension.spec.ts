import { expect, test } from './fixtures';

test.describe('Vade Chrome extension', () => {
  test('loads the Manifest V3 service worker', async ({ context, extensionId }) => {
    expect(extensionId).toMatch(/^[a-p]{32}$/);

    const serviceWorker = context.serviceWorkers()[0];
    expect(serviceWorker).toBeTruthy();
    expect(serviceWorker.url()).toBe(`chrome-extension://${extensionId}/service-worker.js`);
  });

  test('opens the popup UI from the unpacked extension', async ({ page, extensionId }) => {
    await page.goto(`chrome-extension://${extensionId}/popup.html`);

    await expect(page).toHaveTitle('Vade');
    await expect(page.getByRole('heading', { name: 'Vade', level: 1 })).toBeVisible();
    await expect(page.locator('#signin-form')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  });
});
