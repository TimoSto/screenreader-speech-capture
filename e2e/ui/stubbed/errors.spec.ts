import type { Page } from '@playwright/test';
import type { SessionDto } from '@screenreader-speech-capture/shared';
import type { StubBridge } from '../../support/stub-bridge.js';
import { expect, open, test } from './fixtures.js';

// What the UI does with the bridge's refusal: it shows the bridge's own message.

const MESSAGE = 'The bridge is shutting down';

/** Gives the stub one session, current or ended. */
function oneSession(stub: StubBridge, { current }: { current: boolean }): void {
  const session: SessionDto = {
    id: 7,
    name: 'checkout',
    run: null,
    client: null,
    startedAt: '2026-01-01T00:00:00.000Z',
    endedAt: current ? null : '2026-01-01T00:00:05.000Z',
    startSeq: 0,
    firstSeq: 1,
    lastSeq: 2,
    entries: 2,
  };
  stub.sessions = {
    sessions: [session],
    currentId: current ? session.id : null,
    outsideEntries: 0,
  };
}

const alert = (page: Page) => page.getByRole('alert').filter({ hasText: MESSAGE });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('a refused session start shows why, and the dialog stays', async ({ page, stub }) => {
  stub.refuse('POST /sessions', 'SERVICE_UNAVAILABLE', MESSAGE);
  await open(page);

  await button(page, 'Start a session').click();
  await page.getByRole('textbox', { name: 'Name' }).fill('checkout');
  await button(page, 'Start').click();

  await expect(alert(page)).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('checkout');
});

test('a refused session end shows why', async ({ page, stub }) => {
  oneSession(stub, { current: true });
  stub.refuse('POST /sessions/end', 'SERVICE_UNAVAILABLE', MESSAGE);
  await open(page);

  await button(page, 'End session #7').click();
  await button(page, 'End session').click();

  await expect(alert(page)).toBeVisible();
});

test('a refused marker shows why, and keeps its label', async ({ page, stub }) => {
  stub.refuse('POST /markers', 'SERVICE_UNAVAILABLE', MESSAGE);
  await open(page);

  await button(page, 'Add marker').click();
  await page.getByRole('textbox', { name: 'Label' }).fill('step 1');
  await button(page, 'Add').click();

  await expect(alert(page)).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Label' })).toHaveValue('step 1');
});

test('a refused clear shows why, and the speech stays', async ({ page, stub }) => {
  stub.say('still here');
  stub.refuse('DELETE /speech', 'SERVICE_UNAVAILABLE', MESSAGE);
  await open(page);

  await button(page, 'Clear speech').click();
  await button(page, 'Clear').click();

  await expect(alert(page)).toBeVisible();
  await expect(page.getByRole('cell', { name: 'still here' })).toBeAttached();
});

test('a refused clear of all speech shows why, and the speech stays', async ({ page, stub }) => {
  oneSession(stub, { current: false });
  stub.refuse('DELETE /speech', 'SERVICE_UNAVAILABLE', MESSAGE);
  await open(page);

  await button(page, 'Clear all speech').click();
  await button(page, 'Clear all').click();

  await expect(alert(page)).toBeVisible();
  await expect(page.getByRole('option', { name: /^checkout,/ })).toBeAttached();
});

test('a refused delete shows why, and the session stays', async ({ page, stub }) => {
  oneSession(stub, { current: false });
  stub.refuse('DELETE /sessions', 'SERVICE_UNAVAILABLE', MESSAGE);
  await open(page, './?session=7');

  await button(page, 'Delete session').click();
  await button(page, 'Delete').click();

  await expect(alert(page)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'checkout #7' })).toBeAttached();
});

test('a refused save shows why under the form and keeps what was typed', async ({ page, stub }) => {
  stub.refuse('PUT /config', 'INTERNAL', 'The config file is read-only');
  await open(page, './settings');
  const size = page.getByRole('textbox', { name: 'Speech buffer size' });

  await size.fill('500');
  await button(page, 'Save speech capture settings').click();

  const capture = page.getByRole('region', { name: 'Speech capture' });
  await expect(capture.getByRole('alert')).toHaveText('The config file is read-only');
  await expect(size).toHaveValue('500');
});

test('a refused save that names a setting shows why on its field', async ({ page, stub }) => {
  stub.refuse('PUT /config', 'INVALID_REQUEST', 'buffer.maxEntries is too large', {
    field: 'buffer.maxEntries',
  });
  await open(page, './settings');
  const size = page.getByRole('textbox', { name: 'Speech buffer size' });

  await size.fill('500');
  await button(page, 'Save speech capture settings').click();

  // The setting's label in place of its name in the API.
  await expect(size).toBeFocused();
  await expect(size).toHaveAccessibleDescription(
    /Speech buffer size is too large\. Nothing was saved\./,
  );
  await expect(size).toHaveAttribute('aria-invalid', 'true');
  await expect(size).toHaveValue('500');
});
