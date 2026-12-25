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

test('the monitor shows what the screen reader says', async ({ page, bridge, speechLog }) => {
  await page.goto('./');
  await expect(page).toHaveTitle('Monitor · Screenreader Speech Capture');
  await expect(speechLog.empty).toBeVisible();

  await speak(bridge.tcpPort, ['Submit, button'], { voice: 'e2e' });

  await expect(speechLog.cell('Submit, button')).toBeVisible();
});

test('the monitor shows the speech and markers from before it was opened', async ({
  page,
  bridge,
  speechLog,
}) => {
  await speak(bridge.tcpPort, ['before the marker']);
  await waitForSpeech(bridge, 'before the marker');
  await addMarker(bridge, 'step 1');
  await speak(bridge.tcpPort, ['after the marker']);
  await waitForSpeech(bridge, 'after the marker');

  await open(page);

  await expect(speechLog.rows).toHaveText([
    /Spoken text/,
    /before the marker/,
    /Marker: step 1/,
    /after the marker/,
  ]);
});

test("a failed test's error marker stands out, and its session says it failed", async ({
  page,
  bridge,
  speechLog,
}) => {
  const { id } = await startSession(bridge, 'login test');
  await addMarker(bridge, 'keys: Tab');
  await addMarker(bridge, 'Test failed: boom', 'error');
  await endSession(bridge);

  await open(page, `./?session=${id}`);

  await expect(speechLog.rows).toHaveText([
    /Spoken text/,
    /Marker: keys: Tab/,
    /Error marker: Test failed: boom/,
  ]);
  await expect(page.getByRole('option', { name: /^login test, failed, / })).toBeVisible();
});

test('an ended session longer than one page of the API is shown whole', async ({
  page,
  bridge,
  speechLog,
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

  // The header row too.
  await expect(speechLog.rows).toHaveCount(lines.length + 1);
  await expect(speechLog.cell('line 1', { exact: true })).toBeAttached();
  await expect(speechLog.cell('line 1001', { exact: true })).toBeVisible();
});

test('a marker added in the log is recorded by the bridge', async ({ page, bridge, speechLog }) => {
  await open(page);

  await page.getByRole('button', { name: 'Add marker' }).click();
  await page.getByRole('textbox', { name: 'Label' }).fill('step 2');
  await page.getByRole('button', { name: 'Add', exact: true }).click();

  await expect(speechLog.cell('Marker: step 2')).toBeVisible();
  expect(await getEntries(bridge)).toMatchObject([{ kind: 'marker', text: 'step 2' }]);
});

test('clearing the speech in the log removes it from the bridge', async ({
  page,
  bridge,
  speechLog,
}) => {
  await speak(bridge.tcpPort, ['to be cleared']);
  await open(page);
  await expect(speechLog.cell('to be cleared')).toBeVisible();

  await page.getByRole('button', { name: 'Clear speech' }).click();
  await page.getByRole('button', { name: 'Clear', exact: true }).click();

  await expect(speechLog.empty).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Speech cleared.' })).toBeAttached();
  expect(await getEntries(bridge)).toEqual([]);
});

test('speech cleared through the API leaves the log', async ({ page, bridge, speechLog }) => {
  await speak(bridge.tcpPort, ['cleared elsewhere']);
  await open(page);
  await expect(speechLog.cell('cleared elsewhere')).toBeVisible();

  await clearSpeech(bridge);

  await expect(speechLog.empty).toBeVisible();
});

test('deleting an ended session removes it and shows the one before it', async ({
  page,
  bridge,
  speechLog,
}) => {
  const older = await startSession(bridge, 'older');
  await speak(bridge.tcpPort, ['older speech']);
  await waitForSpeech(bridge, 'older speech');
  const newer = await startSession(bridge, 'newer');
  await speak(bridge.tcpPort, ['newer speech']);
  await waitForSpeech(bridge, 'newer speech');
  await endSession(bridge);
  await open(page, `./?session=${newer.id}`);
  await expect(speechLog.cell('newer speech')).toBeVisible();

  await page.getByRole('button', { name: 'Delete session' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();

  await expect(page.getByRole('heading', { name: `older #${older.id}` })).toBeVisible();
  await expect(speechLog.cell('older speech')).toBeVisible();
  await expect(page.getByRole('option', { name: /^newer,/ })).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Session deleted.' })).toBeAttached();
  expect((await listSessions(bridge)).sessions.map((session) => session.id)).toEqual([older.id]);
});

test('a second Enter while the dialog closes does not delete the next session', async ({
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
  await page.getByRole('button', { name: 'Delete session' }).click();
  const confirm = page.getByRole('button', { name: 'Delete', exact: true });
  await expect(confirm).toBeVisible();
  // In the page, to hit the moment on a slow machine too: the next session is already shown, and
  // the dialog hasn't gone yet (its closing animation takes 150 ms).
  await page.evaluate(`document.addEventListener('close', ({ target }) => {
    if (target.localName !== 'md-dialog') return;
    let gone = false;
    target.addEventListener('closed', () => (gone = true), { once: true });
    const again = () => {
      if (gone) return;
      const shown = [...document.querySelectorAll('h2')].some((h2) => h2.textContent.includes('older'));
      if (!shown) return void setTimeout(again);
      document.documentElement.dataset.again = 'sent';
      target.querySelector('form').requestSubmit();
    };
    again();
  }, { capture: true })`);
  const deletions: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'DELETE') deletions.push(request.url());
  });

  await confirm.click();

  await expect(page.getByRole('heading', { name: `older #${older.id}` })).toBeFocused();
  await expect(page.locator('html')).toHaveAttribute('data-again', 'sent');
  expect(deletions).toHaveLength(1);
  expect((await listSessions(bridge)).sessions.map((session) => session.id)).toEqual([older.id]);
});
