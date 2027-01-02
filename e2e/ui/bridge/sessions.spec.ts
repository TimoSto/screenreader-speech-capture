import type { Page } from '@playwright/test';
import type { BridgeProcess } from '../../support/bridge-process.js';
import { speak } from '../../support/voice.js';
import { endSession, getEntries, listSessions, startSession, waitForSpeech } from '../api.js';
import { expect, open, test } from '../fixtures.js';

/** The pane reads the list every 3 s: how long a change made elsewhere may take to show. */
const LIST_TIMEOUT_MS = 10_000;

/** Speaks one line and waits until the bridge has recorded it, in the session that is current. */
async function say(bridge: BridgeProcess, line: string): Promise<void> {
  await speak(bridge.tcpPort, [line]);
  await waitForSpeech(bridge, line);
}

const heading = (page: Page, session: string) => page.getByRole('heading', { name: session });
/** A session's row in the pane; its name is followed by what a screen reader hears of it. */
const row = (page: Page, name: string) =>
  page.getByRole('option', { name: new RegExp(`^${name},`) });

test('a session started and ended in the pane gets its own speech', async ({
  page,
  bridge,
  speechLog,
}) => {
  await open(page);

  await page.getByRole('button', { name: 'Start a session' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('checkout');
  await page.getByRole('button', { name: 'Start', exact: true }).click();

  await expect(row(page, 'checkout')).toHaveAttribute('aria-selected', 'true');
  const id = (await listSessions(bridge)).currentId;
  await expect(heading(page, `checkout #${id}`)).toBeVisible();
  await say(bridge, 'during the session');
  await expect(speechLog.cell('during the session')).toBeVisible();

  await page.getByRole('button', { name: `End session #${id}` }).click();
  await page.getByRole('button', { name: 'End session', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Session ended.' })).toBeAttached();

  await expect(page.getByRole('button', { name: 'Start a session' })).toBeVisible();
  expect((await listSessions(bridge)).currentId).toBeNull();
  await say(bridge, 'after the session');
  expect(await getEntries(bridge)).toMatchObject([
    { text: 'during the session', sessionId: id },
    { text: 'after the session', sessionId: null },
  ]);
  await row(page, 'Records outside sessions').click();
  await expect(speechLog.rows).toHaveText([/Spoken text/, /after the session/]);
  await row(page, 'checkout').click();
  await expect(speechLog.rows).toHaveText([/Spoken text/, /during the session/]);
});

test('a start in the pane never ends a session another client started meanwhile', async ({
  page,
  bridge,
}) => {
  await open(page);
  // The list stays as it was first read: the start comes before the pane knows of the session.
  let listHeld = true;
  let starts = 0;
  await page.route('**/api/sessions', (route) => {
    const read = route.request().method() === 'GET';
    if (!read) starts++;
    return read && listHeld ? route.abort() : route.continue();
  });
  await page.getByRole('button', { name: 'Start a session' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('by hand');
  const other = await startSession(bridge, 'test run');

  await page.keyboard.press('Enter');

  await expect(page.getByRole('alert').filter({ hasText: `Session ${other.id}` })).toBeVisible();
  expect((await listSessions(bridge)).currentId).toBe(other.id);

  listHeld = false;
  await expect(page.getByText('A session is running')).toBeVisible({
    timeout: LIST_TIMEOUT_MS,
  });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert').filter({ hasText: 'A session is running' })).toBeVisible();
  expect(starts).toBe(1);
  expect((await listSessions(bridge)).currentId).toBe(other.id);

  await endSession(bridge);
  await expect(page.getByText('A session is running')).toBeHidden({
    timeout: LIST_TIMEOUT_MS,
  });
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('by hand');
  await page.keyboard.press('Enter');
  await expect(row(page, 'by hand')).toHaveAttribute('aria-selected', 'true');
});

test('a session of another client appears in the pane and is followed', async ({
  page,
  bridge,
  speechLog,
}) => {
  await open(page);

  for (const name of ['first', 'second']) {
    const { id } = await startSession(bridge, name);

    await expect(heading(page, `${name} #${id}`)).toBeVisible({ timeout: LIST_TIMEOUT_MS });
    await say(bridge, `speech of ${name}`);
    await expect(speechLog.rows).toHaveText([/Spoken text/, new RegExp(`speech of ${name}`)]);
  }
});

test('a selected session stays selected when a new one starts, and after a reload', async ({
  page,
  bridge,
  speechLog,
}) => {
  const first = await startSession(bridge, 'first');
  await say(bridge, 'speech of first');
  const second = await startSession(bridge, 'second');
  await say(bridge, 'speech of second');
  await open(page);
  await expect(heading(page, `second #${second.id}`)).toBeVisible();

  await row(page, 'first').click();

  await expect(page).toHaveURL(new RegExp(`\\?session=${first.id}$`));
  await startSession(bridge, 'third');
  await expect(row(page, 'third')).toBeVisible({ timeout: LIST_TIMEOUT_MS });
  await expect(heading(page, `first #${first.id}`)).toBeVisible();

  await page.reload();

  await expect(heading(page, `first #${first.id}`)).toBeVisible();
  await expect(row(page, 'first')).toHaveAttribute('aria-selected', 'true');
  await expect(speechLog.rows).toHaveText([/Spoken text/, /speech of first/]);
});

test('clearing all speech removes it and the ended sessions from the bridge', async ({
  page,
  bridge,
}) => {
  await startSession(bridge, 'old run');
  await say(bridge, 'in the old session');
  await endSession(bridge);
  await say(bridge, 'outside any session');
  const running = await startSession(bridge, 'running');
  await say(bridge, 'in the running session');
  await open(page);

  await page.getByRole('button', { name: 'Clear all speech', exact: true }).click();
  await page.getByRole('button', { name: 'Clear all', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'All speech cleared.' })).toBeAttached();

  await expect.poll(async () => (await getEntries(bridge)).length).toBe(0);
  const { sessions, currentId } = await listSessions(bridge);
  expect(currentId).toBe(running.id);
  expect(sessions.map((session) => session.id)).toEqual([running.id]);
  await expect(page.getByRole('button', { name: 'Clear all speech', exact: true })).toBeDisabled({
    timeout: LIST_TIMEOUT_MS,
  });
});
