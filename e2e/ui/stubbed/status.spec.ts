import type { Page } from '@playwright/test';
import { expect, open, test } from './fixtures.js';

const chips = (page: Page) =>
  page.getByRole('list', { name: 'Bridge status' }).getByRole('listitem');

test('a starting service has a chip', async ({ page, stub }) => {
  stub.setPlaywright('starting');

  await open(page);

  await expect(chips(page)).toContainText(['Playwright 1.65.1, starting']);
});

test('a crashed service is shown, and said by its chip alone', async ({ page, stub }) => {
  stub.setPlaywright('crashed');

  await open(page);

  await expect(chips(page)).toContainText(['Playwright 1.65.1, crashed']);
  // The header's live region speaks only the result of a refresh: reading the page would hear the
  // problem twice.
  await expect(page.getByRole('banner').getByRole('status')).toHaveText('');
});

test('a service that is off has no chip', async ({ page, stub }) => {
  stub.setPlaywright('stopped');

  await open(page);

  await expect(page.getByRole('banner')).toBeVisible();
  await expect(chips(page)).toHaveCount(0);
});
