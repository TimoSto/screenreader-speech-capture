import type { SessionDto } from '@screenreader-speech-capture/shared';
import { expect, open, test } from './fixtures.js';

const session = (id: number, name: string, endedAt: string | null): SessionDto => ({
  id,
  name,
  run: null,
  client: null,
  startedAt: '2026-01-01T00:00:00.000Z',
  endedAt,
  startSeq: 0,
  firstSeq: null,
  lastSeq: null,
  entries: 0,
});

test('coming back to the monitor opens only the session that is current now', async ({
  page,
  stub,
}) => {
  stub.sessions = {
    sessions: [session(7, 'first', null)],
    currentId: 7,
    outsideEntries: 0,
  };
  await open(page);
  await expect(page.getByRole('heading', { name: 'first #7' })).toBeVisible();
  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();

  stub.sessions = {
    sessions: [session(8, 'second', null), session(7, 'first', '2026-01-01T00:00:05.000Z')],
    currentId: 8,
    outsideEntries: 0,
  };
  const before = stub.requests.length;
  await page.getByRole('link', { name: 'Monitor' }).click();

  await expect(page.getByRole('heading', { name: 'second #8' })).toBeVisible();
  const streams = () =>
    stub.requests
      .slice(before)
      .filter(({ route }) => route === 'GET /speech/stream')
      .map(({ query }) => query.get('session'));
  await expect.poll(streams).toEqual(['8']);
});
