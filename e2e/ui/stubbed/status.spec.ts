import type { Page } from '@playwright/test';
import { expect, open, test } from './fixtures.js';

const chips = (page: Page) =>
  page.getByRole('list', { name: 'Bridge status' }).getByRole('listitem');

test('a starting and a running service each have a chip', async ({ page, stub }) => {
  stub.setServices('starting', 'running');

  await open(page);

  await expect(chips(page)).toContainText(['Playwright 1.65.1, starting', 'MCP 0.0.86, running']);
});

test('a crashed and a failed service are shown, and said by their chips alone', async ({
  page,
  stub,
}) => {
  stub.setServices('crashed', 'failed');

  await open(page);

  await expect(chips(page)).toContainText(['Playwright 1.65.1, crashed', 'MCP 0.0.86, failed']);
  // The header's live region speaks only the result of a refresh: reading the page would hear the
  // problems twice.
  await expect(page.getByRole('banner').getByRole('status')).toHaveText('');
});

test('a service that is off has no chip', async ({ page, stub }) => {
  stub.setServices('stopped', 'running');

  await open(page);

  await expect(chips(page)).toContainText(['MCP 0.0.86, running']);
});
