import { speak } from '../../support/voice.js';
import {
  addMarker,
  clearSpeech,
  endSession,
  getEntries,
  listSessions,
  startSession,
  waitForSpeech,
} from '../api.js';
import { expect, open, test } from '../fixtures.js';

test('the monitor shows what the screen reader says', async ({ page, bridge }) => {
  await page.goto('./');
  await expect(page).toHaveTitle('Monitor · Speech Capture');
  const log = page.getByRole('region', { name: 'Speech log' });
  await expect(log.getByText('No speech yet')).toBeVisible();

  await speak(bridge.tcpPort, ['Submit, button'], { voice: 'e2e' });

  await expect(log.getByRole('cell', { name: 'Submit, button' })).toBeVisible();
});

test('the monitor shows the speech and markers from before it was opened', async ({
  page,
  bridge,
}) => {
  await speak(bridge.tcpPort, ['before the marker']);
  await waitForSpeech(bridge, 'before the marker');
  await addMarker(bridge, 'step 1');
  await speak(bridge.tcpPort, ['after the marker']);
  await waitForSpeech(bridge, 'after the marker');

  await open(page);

  const rows = page.getByRole('region', { name: 'Speech log' }).getByRole('row');
  await expect(rows).toHaveText([
    /Spoken text/,
    /before the marker/,
    /Marker: step 1/,
    /after the marker/,
  ]);
});

test('an ended session longer than one page of the API is shown whole', async ({
  page,
  bridge,
}) => {
  // The API gives at most 1000 entries in one page.
  const lines = Array.from({ length: 1001 }, (_, index) => `line ${index + 1}`);
  const { id } = await startSession(bridge, 'long');
  await speak(bridge.tcpPort, lines);
  await expect
    .poll(async () => (await listSessions(bridge)).sessions[0]?.entries)
    .toBe(lines.length);
  await endSession(bridge);

  await open(page, `./?session=${id}`);

  const log = page.getByRole('region', { name: 'Speech log' });
  // The header row too.
  await expect(log.getByRole('row')).toHaveCount(lines.length + 1);
  await expect(log.getByRole('cell', { name: 'line 1', exact: true })).toBeAttached();
  await expect(log.getByRole('cell', { name: 'line 1001', exact: true })).toBeVisible();
});

test('a marker added in the log is recorded by the bridge', async ({ page, bridge }) => {
  await open(page);

  await page.getByRole('button', { name: 'Add marker' }).click();
  await page.getByRole('textbox', { name: 'Label' }).fill('step 2');
  await page.getByRole('button', { name: 'Add', exact: true }).click();

  const log = page.getByRole('region', { name: 'Speech log' });
  await expect(log.getByRole('cell', { name: 'Marker: step 2' })).toBeVisible();
  expect(await getEntries(bridge)).toMatchObject([{ kind: 'marker', text: 'step 2' }]);
});

test('clearing the speech in the log removes it from the bridge', async ({ page, bridge }) => {
  await speak(bridge.tcpPort, ['to be cleared']);
  await open(page);
  const log = page.getByRole('region', { name: 'Speech log' });
  await expect(log.getByRole('cell', { name: 'to be cleared' })).toBeVisible();

  await page.getByRole('button', { name: 'Clear speech' }).click();
  await page.getByRole('button', { name: 'Clear', exact: true }).click();

  await expect(log.getByText('No speech yet')).toBeVisible();
  expect(await getEntries(bridge)).toEqual([]);
});

test('speech cleared through the API leaves the log', async ({ page, bridge }) => {
  await speak(bridge.tcpPort, ['cleared elsewhere']);
  await open(page);
  const log = page.getByRole('region', { name: 'Speech log' });
  await expect(log.getByRole('cell', { name: 'cleared elsewhere' })).toBeVisible();

  await clearSpeech(bridge);

  await expect(log.getByText('No speech yet')).toBeVisible();
});

test('deleting an ended session removes it and shows the one before it', async ({
  page,
  bridge,
}) => {
  const older = await startSession(bridge, 'older');
  await speak(bridge.tcpPort, ['older speech']);
  await waitForSpeech(bridge, 'older speech');
  const newer = await startSession(bridge, 'newer');
  await speak(bridge.tcpPort, ['newer speech']);
  await waitForSpeech(bridge, 'newer speech');
  await endSession(bridge);
  await open(page, `./?session=${newer.id}`);
  const log = page.getByRole('region', { name: 'Speech log' });
  await expect(log.getByRole('cell', { name: 'newer speech' })).toBeVisible();

  await page.getByRole('button', { name: 'Delete session' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();

  await expect(page.getByRole('heading', { name: `older #${older.id}` })).toBeVisible();
  await expect(log.getByRole('cell', { name: 'older speech' })).toBeVisible();
  await expect(page.getByRole('option', { name: /^newer,/ })).toHaveCount(0);
  expect((await listSessions(bridge)).sessions.map((session) => session.id)).toEqual([older.id]);
});
