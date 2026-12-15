import type { Page } from '@playwright/test';
import type { SessionDto } from '@screenreader-speech-capture/shared';
import { expect, open, test } from './fixtures.js';

const rows = (page: Page) => page.getByRole('region', { name: 'Speech log' }).getByRole('row');

const ENDED: SessionDto = {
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
};

test('a dropped stream says that it reconnects, and resumes without a gap or a repeat', async ({
  page,
  stub,
}) => {
  stub.say('before');
  await open(page);
  await expect(rows(page)).toHaveText([/Spoken text/, /before/]);
  const lost = page.getByText('Connection lost, reconnecting…');

  stub.dropStreams();

  await expect(lost).toBeVisible();
  stub.say('while away');
  stub.resumeStreams();
  // The browser tries again after a few seconds.
  await expect(lost).toHaveCount(0, { timeout: 10_000 });
  stub.say('after');
  await expect(rows(page)).toHaveText([/Spoken text/, /before/, /while away/, /after/]);
  const reconnect = stub.requests.findLast(({ route }) => route === 'GET /speech/stream');
  expect(reconnect?.lastEventId).toBe('1');
});

test('a stream that is back says so, also without new speech', async ({ page, stub }) => {
  stub.say('before');
  await open(page);
  await expect(rows(page)).toHaveText([/Spoken text/, /before/]);

  stub.dropStreams();
  await expect(page.getByText('Connection lost, reconnecting…')).toBeVisible();
  stub.resumeStreams();

  // The browser tries again after a few seconds.
  await expect(page.getByText('Connected again.')).toBeVisible({ timeout: 10_000 });
});

test('a live stream that is refused is reported in the log', async ({ page, stub }) => {
  stub.refuse('GET /speech/stream', 'SERVICE_UNAVAILABLE', 'The bridge is shutting down');

  await open(page);

  await expect(page.getByRole('alert')).toHaveText('The speech could not be loaded.');
  await expect(page.getByText('Connection lost, reconnecting…')).toHaveCount(0);
});

test('a reconnect that is refused is reported, and the speech stays', async ({ page, stub }) => {
  stub.say('before');
  await open(page);
  await expect(rows(page)).toHaveText([/Spoken text/, /before/]);
  stub.refuse('GET /speech/stream', 'SERVICE_UNAVAILABLE', 'The bridge is shutting down');

  stub.dropStreams();

  // The browser tries again after a few seconds, and gives up on the refusal.
  await expect(page.getByRole('alert')).toHaveText('The speech could not be loaded.', {
    timeout: 10_000,
  });
  await expect(page.getByText('Connection lost, reconnecting…')).toHaveCount(0);
  await expect(rows(page)).toHaveText([/Spoken text/, /before/]);
});

test('an ended session that is refused is reported in the log', async ({ page, stub }) => {
  stub.sessions = { sessions: [ENDED], currentId: null, outsideEntries: 0 };
  stub.refuse('GET /speech', 'SERVICE_UNAVAILABLE', 'The bridge is shutting down');

  await open(page, `./?session=${ENDED.id}`);

  await expect(page.getByRole('alert')).toHaveText('The speech could not be loaded.');
});

test('a refused stream is reported by the speech test', async ({ page, stub }) => {
  stub.refuse('GET /speech/stream', 'SERVICE_UNAVAILABLE', 'The bridge is shutting down');
  await open(page, './setup');

  await page.getByRole('button', { name: 'Listen', exact: true }).click();

  await expect(
    page.getByText('The check failed: The speech stream is not available.'),
  ).toBeVisible();
});
