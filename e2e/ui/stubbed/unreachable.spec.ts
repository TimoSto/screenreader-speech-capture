import type { Page } from '@playwright/test';
import type { StubBridge } from '../../support/stub-bridge.js';
import { expect, open, test } from './fixtures.js';

/** The header's chip while the bridge can't be reached. */
const unreachable = (page: Page) =>
  page
    .getByRole('list', { name: 'Bridge status' })
    .getByRole('listitem')
    .filter({ hasText: 'Bridge unreachable' });
const refresh = (page: Page) => page.getByRole('button', { name: 'Refresh status' });

/** Gives the stub's TCP listener another port, so a page shows whether it has read the status. */
function listenOn(stub: StubBridge, port: number): void {
  stub.status = { ...stub.status, tcp: { ...stub.status.tcp, port } };
}

test('the monitor says that the bridge is gone, and reads it again once it answers', async ({
  page,
  stub,
}) => {
  stub.down();
  await open(page);
  await expect(unreachable(page)).toBeVisible();
  await expect(refresh(page)).toBeVisible();
  const said = page.getByRole('banner').getByRole('status');
  await expect(said).toHaveText('');

  await refresh(page).click();
  await expect(said).toHaveText('Bridge still unreachable.');

  stub.status = { ...stub.status, mcp: { ...stub.status.mcp, state: 'running' } };
  stub.sessions = {
    sessions: [
      {
        id: 7,
        name: 'checkout',
        run: null,
        client: null,
        startedAt: '2026-01-01T00:00:00.000Z',
        endedAt: '2026-01-01T00:00:05.000Z',
        startSeq: 0,
        firstSeq: 1,
        lastSeq: 2,
        entries: 2,
      },
    ],
    currentId: null,
    outsideEntries: 0,
  };
  stub.up();
  await refresh(page).click();

  await expect(page.getByRole('list', { name: 'Bridge status' })).toContainText(
    'MCP 0.0.86, running',
  );
  await expect(unreachable(page)).toHaveCount(0);
  await expect(refresh(page)).toHaveCount(0);
  await expect(said).toHaveText('Bridge connected.');
  // The sessions pane reads its list again by itself.
  await expect(page.getByRole('option', { name: /^checkout,/ })).toBeVisible({ timeout: 10_000 });
});

test('the Settings page says that the bridge is gone and shows the settings after Try again', async ({
  page,
  stub,
}) => {
  stub.down();
  await open(page, './settings');
  const alert = page.getByRole('alert').filter({ hasText: "its settings can't be read" });
  await expect(alert).toBeVisible();
  await expect(unreachable(page)).toBeVisible();

  stub.up();
  await page.getByRole('button', { name: 'Try again' }).click();

  await expect(page.getByRole('textbox', { name: 'Speech buffer size' })).toHaveValue('10000');
  await expect(alert).toHaveCount(0);
  // The button went away with the alert: the first section's heading has the focus.
  await expect(page.getByRole('heading', { name: 'Speech capture' })).toBeFocused();
});

test('the Setup check says that the bridge is gone and shows its rows after Try again', async ({
  page,
  stub,
}) => {
  stub.down();
  await open(page, './setup');
  const alert = page.getByRole('alert').filter({ hasText: 'The bridge is not reachable.' });
  await expect(alert).toBeVisible();
  await expect(unreachable(page)).toBeVisible();

  stub.up();
  await page.getByRole('button', { name: 'Try again' }).click();

  await expect(page.getByRole('list', { name: 'Setup status' })).toContainText(
    'Listening on port 4449',
  );
  await expect(alert).toHaveCount(0);
  await expect(unreachable(page)).toHaveCount(0);
});

test("the instructions open with the defaults and take the bridge's values once it answers", async ({
  page,
  stub,
}) => {
  listenOn(stub, 5000);
  stub.down();
  await open(page, './setup/instructions');
  await expect(unreachable(page)).toBeVisible();
  await expect(
    page.getByText(
      'English: NVDA lists it as Text To Socket 127.0.0.1:4449 (English), JAWS as sscEnglish.',
    ),
  ).toBeVisible();

  stub.up();
  await refresh(page).click();

  await expect(
    // The port moves into the name NVDA shows; the ids JAWS shows stay the same.
    page.getByText(
      'English: NVDA lists it as Text To Socket 127.0.0.1:5000 (English), JAWS as sscEnglish.',
    ),
  ).toBeVisible();
  await expect(unreachable(page)).toHaveCount(0);
});
