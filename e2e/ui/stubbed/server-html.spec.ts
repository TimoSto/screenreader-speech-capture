import type { SessionDto } from '@screenreader-speech-capture/shared';
import { expect, open, test } from './fixtures.js';

const session: SessionDto = {
  id: 7,
  name: 'checkout',
  run: null,
  client: null,
  startedAt: '2026-01-01T00:00:00.000Z',
  endedAt: null,
  startSeq: 0,
  firstSeq: null,
  lastSeq: null,
  entries: 0,
};

test.beforeEach(({ stub }) => {
  stub.sessions = { sessions: [session], currentId: 7, outsideEntries: 0 };
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test("the server's HTML has the sessions", async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('listbox', { name: 'Session to show' })).toContainText('checkout');
  });
});

test("a collapsed pane is collapsed in the server's HTML after a reload", async ({ page }) => {
  await open(page, './');
  await page.getByRole('button', { name: 'Collapse sessions' }).click();
  await expect(page.getByRole('button', { name: 'Expand sessions' })).toBeVisible();

  const response = await page.reload();

  expect(await response!.text()).not.toContain('role="listbox"');
  await expect(page.getByRole('button', { name: 'Expand sessions' })).toBeVisible();
});
