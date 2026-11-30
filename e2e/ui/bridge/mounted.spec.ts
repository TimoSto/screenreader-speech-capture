import fs from 'node:fs/promises';
import { speak } from '../../support/voice.js';
import { endSession, getEntries, listSessions, startSession, waitForSpeech } from '../api.js';
import { expect, open, test } from '../fixtures.js';

// What ships: the UI the bridge serves under /ui/ on its own port.
test.use({ mounted: true });

test('the bare address leads to the UI, and the navigation reaches each page', async ({
  page,
  bridge,
}) => {
  // Such as a file the package lacks, or one the content security policy refuses.
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`);
  });

  await open(page, bridge.url);

  await expect(page).toHaveURL(`${bridge.url}/ui/`);
  await expect(page).toHaveTitle('Monitor · Speech Capture');
  for (const [link, title] of [
    ['Settings', 'Settings'],
    ['Setup', 'Setup'],
    // A tab of the Setup page.
    ['Instructions', 'Setup instructions'],
    ['Monitor', 'Monitor'],
  ] as const) {
    await page.getByRole('link', { name: link, exact: true }).click();
    await expect(page).toHaveTitle(`${title} · Speech Capture`);
  }
  expect(problems).toEqual([]);
});

test('changes made in the UI reach the bridge', async ({ page, bridge }) => {
  await open(page);

  await page.getByRole('button', { name: 'Start a session' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('shipped');
  await page.getByRole('button', { name: 'Start', exact: true }).click();

  await expect
    .poll(async () => (await listSessions(bridge)).sessions)
    .toMatchObject([{ name: 'shipped', endedAt: null }]);

  // A request without a body, which the UI's server checks for its origin like any other.
  await page.getByRole('button', { name: /^End session \d+$/ }).click();
  // The session has no entries, so ending it drops it.
  await page.getByRole('button', { name: 'End session', exact: true }).click();

  await expect.poll(async () => (await listSessions(bridge)).sessions).toEqual([]);

  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('textbox', { name: 'Speech buffer size' }).fill('500');
  await page.getByRole('button', { name: 'Save speech capture settings' }).click();

  await expect(page.getByText('Saved. Restart the bridge to apply.')).toBeVisible();
  expect(JSON.parse(await fs.readFile(bridge.configFile, 'utf8'))).toEqual({
    buffer: { maxEntries: 500 },
  });
});

// Clearing and deleting send `DELETE` requests without a body, which the UI's server refuses
// unless the bridge tells it the right protocol for its origin check.
test('speech cleared in the mounted UI is gone from the bridge', async ({ page, bridge }) => {
  await speak(bridge.tcpPort, ['to be cleared']);
  await waitForSpeech(bridge, 'to be cleared');
  await open(page);
  await expect(page.getByText('to be cleared')).toBeVisible();

  await page.getByRole('button', { name: 'Clear speech' }).click();
  await page.getByRole('button', { name: 'Clear', exact: true }).click();

  await expect.poll(() => getEntries(bridge)).toEqual([]);
  await expect(page.getByText('No speech yet')).toBeVisible();
});

test('a session deleted in the mounted UI is gone from the bridge', async ({ page, bridge }) => {
  const { id } = await startSession(bridge, 'to be deleted');
  await speak(bridge.tcpPort, ['in the session']);
  await waitForSpeech(bridge, 'in the session');
  await endSession(bridge);
  await open(page, `./?session=${id}`);

  await page.getByRole('button', { name: 'Delete session' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();

  await expect.poll(async () => (await listSessions(bridge)).sessions).toEqual([]);
  expect(await getEntries(bridge)).toEqual([]);
  await expect(page.getByRole('heading', { name: 'Records outside sessions' })).toBeVisible();
});

test("opened on the bridge's machine, the log is hidden from the screen reader", async ({
  page,
  bridge,
}) => {
  await open(page);

  await speak(bridge.tcpPort, ['not for the screen reader']);

  await expect(page.getByRole('note')).toContainText(
    'The speech log is hidden from the screen reader.',
  );
  // On the screen, but not in the accessibility tree.
  await expect(page.getByText('not for the screen reader')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'not for the screen reader' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Speech log' })).toHaveCount(0);
});
