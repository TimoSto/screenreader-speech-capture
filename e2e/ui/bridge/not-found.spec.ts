import { expect, test } from '../fixtures.js';

test('an unknown address shows "Page not found" in the app, with a way back', async ({ page }) => {
  const response = await page.goto('./no-such-page');
  expect(response?.status()).toBe(404);

  await expect(page).toHaveTitle('Page not found · Screenreader Speech Capture');
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Pages' })).toBeVisible();

  await page.getByRole('link', { name: 'Back to Monitor' }).click();
  await expect(page).toHaveTitle('Monitor · Screenreader Speech Capture');
  await expect(page.getByRole('heading', { level: 1, name: 'Monitor' })).toBeAttached();
});
