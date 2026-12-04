import type { Page } from '@playwright/test';
import type { SessionDto } from '@screenreader-speech-capture/shared';
import type { StubBridge } from '../../support/stub-bridge.js';
import { expect, open, test } from './fixtures.js';

// **Send Insert+T** is pressed only here: a real bridge would type on this machine.

const send = (page: Page) => page.getByRole('button', { name: 'Send Insert+T' });
const heard = (page: Page) =>
  page.getByRole('list', { name: 'Speech that arrived' }).getByRole('listitem');
/** What the page sent that changes something, in order. */
const posts = (stub: StubBridge) => stub.requests.filter(({ route }) => route.startsWith('POST '));

test('Send Insert+T has the bridge capture the speech the keys cause', async ({ page, stub }) => {
  stub.say('before the keys');
  stub.on('POST /input/keys', () => stub.say('Window title'));
  await open(page, './setup');

  await send(page).click();

  await expect(page.getByText('Speech arrived.')).toBeVisible();
  await expect(heard(page)).toHaveText(['Window title']);
  expect(posts(stub)).toMatchObject([
    { route: 'POST /input/keys', body: { keys: 'Insert+T', capture: { firstWithinMs: 5000 } } },
  ]);
});

test('Send Insert+T asks first while a session runs', async ({ page, stub }) => {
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
  stub.status = { ...stub.status, session: { current: session, count: 1 } };
  await open(page, './setup');
  const question = page.getByText('Send Insert+T during a session?');

  await send(page).click();
  await expect(question).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();

  await expect(question).toBeHidden();
  expect(posts(stub)).toEqual([]);

  await send(page).click();
  await page.getByRole('button', { name: 'Send', exact: true }).click();

  await expect.poll(() => posts(stub).map(({ route }) => route)).toEqual(['POST /input/keys']);
});

test('Send Insert+T is off without native input, and says why', async ({ page, stub }) => {
  stub.status = {
    ...stub.status,
    input: {
      ...stub.status.input,
      native: { available: false, backend: null, reason: 'only on Windows' },
    },
  };
  await open(page, './setup');

  await expect(page.getByText("Insert+T can't be sent: only on Windows")).toBeVisible();
  await expect(send(page)).toBeDisabled();
  // Soft-disabled: it keeps the focus and still takes the click.
  await send(page).click({ force: true });
  await page.getByRole('button', { name: 'Listen', exact: true }).click();
  await expect(page.getByText('Listening. Make the screen reader speak')).toBeVisible();

  expect(posts(stub)).toEqual([]);
});

test('refused keys are shown with the reason', async ({ page, stub }) => {
  stub.refuse('POST /input/keys', 'INPUT_DISABLED', 'There is no desktop to type into');
  await open(page, './setup');

  await send(page).click();

  await expect(page.getByText('The check failed: There is no desktop to type into')).toBeVisible();
});

test('keys that bring no speech are reported', async ({ page }) => {
  await open(page, './setup');

  await send(page).click();

  await expect(page.getByText('Nothing arrived.')).toBeVisible();
  await expect(page.getByText('Insert+T was sent.')).toBeVisible();
});
