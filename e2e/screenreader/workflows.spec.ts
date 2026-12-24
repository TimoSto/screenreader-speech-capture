// Whole tasks by keyboard and speech alone (docs/ROADMAP.md#m9-e2e-tests-, `workflows.spec.ts`).
// Each test is one task from its start to its end, with only the keys a screen reader user presses
// and what NVDA says; the page is checked where speech can't tell. Typing a value isn't what is
// tested: a field is filled through the browser once the screen reader has reached it. What the
// single steps say in detail is in the specs of their pages.
import type { Page } from '@playwright/test';
import type { SpeechRecorder } from '@screenreader-speech-capture/client/playwright';
import { freePort } from '../support/ui-server.js';
import { getConfig, listSessions } from '../ui/api.js';
import {
  ANNOUNCEMENT,
  expect,
  openAndListen,
  PAGE_LOAD,
  stubbedTest,
  test,
} from './harness/fixtures.js';
import { testAddress } from './harness/environment.js';
import { follow, tabIn, tabTo, type Keys } from './harness/keys.js';
import {
  confirm,
  labelField,
  nameField,
  openDialog,
  sayLine,
  tabToToolbar,
} from './harness/monitor.js';
import { numbered, spoken } from './harness/patterns.js';
import { field } from './harness/settings.js';
import { tabToListen } from './harness/setup.js';
import { button, dialog, status } from './harness/ui.js';
import { pageKeys } from './harness/page-keys.js';

// Whole tasks press many keys, and each waits for the screen reader to fall quiet.
test.describe.configure({ timeout: 240_000 });

stubbedTest(
  'first setup: find what is missing on the check, follow its help, run the speech test',
  async ({ page, stub, screenReader: { speech, recordKeys, walkKeys, walkTo, keys } }) => {
    const press = { recordKeys, walkTo, keys };
    // The stub's VM is set up but for the screen reader's voice: none has connected.
    await openAndListen(page, speech, './setup');

    // What is missing: reading the check's rows with the arrows, one hasn't anything yet.
    await recordKeys(keys.top);
    await walkTo(keys.nextHeadingAt(2), { words: 'Status' }, { max: 1 });
    const rows = await walkKeys(pageKeys.down, { until: { words: 'None yet' } });
    expect(rows.slice(-2)).toSayInOrder([
      { words: 'Voice connected' },
      { words: 'None yet: the voice connects with its first words' },
    ]);

    // Its help, the link that names the row: the steps for the screen reader.
    const help = await tabIn(press, /^Status\b/, { words: 'help for Voice connected' });
    expect(help).toSay(spoken('Select the voice (help for Voice connected)'));
    const steps = await follow(press, page, /\/setup\/instructions#screen-reader-heading$/);
    expect(steps).toSay({ words: 'Screen reader' });
    const nvdaSteps = await walkKeys(pageKeys.down, { until: { words: 'Open the NVDA menu' } });
    expect(nvdaSteps).toSay({ words: 'Select the socket voice' });

    // The user selects the voice in NVDA; then back to the check, which finds it.
    const { status: before } = stub;
    stub.status = {
      ...before,
      tcp: {
        ...before.tcp,
        connections: [{ id: 1, voice: 'sscEnglish', connectedAt: '2026-01-01T00:00:01.000Z' }],
      },
    };
    await recordKeys(pageKeys.back, PAGE_LOAD);
    await expect(page).toHaveURL(/\/setup$/);
    await tabIn(press, /^Status\b/, { words: 'Check again' });
    await recordKeys(pageKeys.enter);
    await recordKeys(keys.top);
    await walkTo(keys.nextHeadingAt(2), { words: 'Status' }, { max: 1 });
    // NVDA reads the voice's name "sscEnglish" as two words (recorded on the VM).
    const found = await walkTo(pageKeys.down, { words: '1 connection' });
    expect(found).toSay(/\b1 connection \(voice ssc\s*English\)/i);

    // And the speech test: listening, then the voice's speech arrives.
    const listen = await tabToListen(press);
    expect(listen).toSay({ words: 'Listen' });
    const listening = await speech.record(async () => {
      await recordKeys(pageKeys.enter);
      await expect(status(page, 'Listening.')).toBeVisible();
    }, ANNOUNCEMENT);
    expect(listening).toSay({ words: 'Listening.' });
    const heard = await speech.record(async () => {
      stub.say('Window title of the test');
      await expect(status(page, 'Speech arrived.')).toBeVisible();
    }, ANNOUNCEMENT);
    expect(heard).toSay({ words: 'Speech arrived.' });
  },
);

/**
 * Adds a marker with `label` from the focused Add marker. Afterwards the focus is back on it, and
 * NVDA is in focus mode: Escape returns to browse mode.
 */
async function addMarker(press: Keys, page: Page, speech: SpeechRecorder, label: string) {
  await expect(button(page, 'Add marker')).toBeFocused();
  await openDialog(press, page);
  await speech.record(() => labelField(page).fill(label));
  await press.recordKeys(pageKeys.enter);
  await expect(dialog(page)).toBeHidden();
  await expect(button(page, 'Add marker')).toBeFocused();
}

// Explore a page by hand: start a session, add markers, read the log, end it, find it again and
// delete it.
test('explore a page by hand', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkKeys, walkTo, keys },
}) => {
  const press = { recordKeys, walkTo, keys };
  await openAndListen(page, speech);

  // Start a session from the sessions pane.
  await tabIn(press, /^Sessions\b/, { words: 'Start a session' });
  const opened = await openDialog(press, page);
  expect(opened).toSay({ words: 'Start a session' });
  await speech.record(() => nameField(page).fill('explore test'));
  const started = await recordKeys(pageKeys.enter);
  const { currentId: id } = await listSessions(bridge);
  expect(id).not.toBeNull();
  expect(started).toSay(numbered('End session', id!));
  const heading = numbered('explore test', id!);

  // The screen reader on the page under test speaks; markers split the steps.
  const first = await tabToToolbar(press, heading);
  expect(first).toSay({ words: 'Add marker' });
  await addMarker(press, page, speech, 'step 1');
  await sayLine(bridge, 'the first step speaks');
  await addMarker(press, page, speech, 'step 2');
  await sayLine(bridge, 'the second step speaks');

  // Read the log with the arrows, in browse mode: markers and lines, in their order.
  await recordKeys(pageKeys.escape);
  await recordKeys(keys.top);
  await walkTo(keys.nextLandmark, { words: 'Speech log' });
  const read = await walkKeys(pageKeys.down, { until: { words: 'the second step speaks' } });
  expect(read).toSayInOrder([
    'Marker: step 1',
    'the first step speaks',
    'Marker: step 2',
    'the second step speaks',
  ]);

  // End it: the focus goes back to Start a session.
  await tabIn(press, /^Sessions\b/, { words: 'End session' });
  const asked = await openDialog(press, page);
  expect(asked).toSay(numbered('End session', id!));
  const ended = await confirm(press, 'End session');
  expect(ended).toSay({ words: 'Start a session' });
  await expect(button(page, 'Start a session')).toBeFocused();

  // Find it again in the list: still the one shown, no longer live.
  const listed = await tabIn(press, /^Sessions\b/, { words: 'Session to show' });
  expect(listed).toSay({ words: 'explore test' });
  expect(listed).not.toSay({ words: 'live' });
  await expect(page.getByRole('option', { name: /^explore test\b/, selected: true })).toBeFocused();

  // And delete it from its log's toolbar. Escape leaves the list's focus mode first.
  await recordKeys(pageKeys.escape);
  const del = await tabToToolbar(press, heading);
  expect(del).toSay({ words: 'Delete session' });
  const deleting = await openDialog(press, page);
  expect(deleting).toSay([{ words: 'Delete session?' }, heading]);
  const deleted = await confirm(press, 'Delete');
  expect(deleted).toSay({ words: 'Records outside sessions' });
  expect((await listSessions(bridge)).sessions).toEqual([]);
});

test.describe('with the speech port from the config file', () => {
  test.use({
    // eslint-disable-next-line no-empty-pattern -- Playwright needs the destructuring pattern.
    bridgeOptions: async ({}, use) => {
      const port = await freePort('127.0.0.1');
      await use({ tcpPort: 'config', config: { tcp: { port } } });
    },
  });

  // Change the TCP port and add the new voice's command: save, read what waits for a restart,
  // restart, check again.
  test('change the TCP port', async ({
    page,
    bridge,
    restartBridge,
    screenReader: { speech, recordKeys, walkKeys, walkTo, keys },
  }) => {
    const press = { recordKeys, walkTo, keys };
    const oldPort = bridge.tcpPort;
    const newPort = await freePort('127.0.0.1');
    await openAndListen(page, speech, './settings');

    // The field, its value, and a new one saved with Enter.
    const port = await tabTo(press, { words: 'TCP port' });
    expect(port).toSay({ words: String(oldPort) });
    await speech.record(() => field(page, 'TCP port').fill(String(newPort)));
    const saved = await recordKeys(pageKeys.enter);
    expect(saved).toSay({ words: 'Saved. Restart the bridge to apply.' });
    expect((await getConfig(bridge, 'saved')).tcp.port).toBe(newPort);

    // What waits for the restart: the box's heading, and its line for the port. Escape leaves the
    // field's focus mode, so the heading key isn't typed into it.
    await recordKeys(pageKeys.escape);
    await recordKeys(keys.top);
    await walkTo(keys.nextHeadingAt(2), { words: '1 change waits for a restart' }, { max: 1 });
    const pending = await walkKeys(pageKeys.down, { until: { words: 'Check again' } });
    expect(pending).toSay(
      new RegExp(`TCP port:\\s+${oldPort}\\s+(?:→|right arrow)?\\s*${newPort}`),
    );

    // The restart, then Check again: nothing waits any more.
    await restartBridge();
    const checked = await recordKeys(pageKeys.enter);
    expect(checked).toSay({ words: 'No changes wait for a restart.' });

    // The voice for the new port: the instructions' command, read and copied.
    await tabTo(press, /^\s*Setup\b/);
    await follow(press, page, /\/setup$/);
    await tabTo(press, { words: 'Instructions' });
    await follow(press, page, /\/setup\/instructions$/);
    await recordKeys(keys.top);
    await walkTo(keys.nextHeading, { words: 'Socket voice' });
    const command = await walkTo(pageKeys.down, /\badd-voice\b/);
    expect(command).toSay({ words: String(newPort) });
    expect(command).not.toSay({ words: String(oldPort) });
    await walkTo(pageKeys.tab, { words: 'Copy the voice commands' }, { max: 4 });
    const copied = await recordKeys(pageKeys.enter);
    expect(copied).toSay({ words: 'Copied.' });
  });
});

test.describe('with the UI the bridge mounts', () => {
  // The UI on the bridge's own port, as installed: losing the bridge loses the page's server too.
  // The VM reaches it on the test machine's address; opened from there, the log is shown.
  const { host, port } = testAddress();
  test.use({
    bridgeOptions: { args: ['--http-host', host, '--http-port', String(port)] },
    // eslint-disable-next-line no-empty-pattern -- Playwright needs the destructuring pattern.
    baseURL: async ({}, use) => {
      await use(`http://${host}:${port}/ui/`);
    },
  });

  test('lose the bridge while reading the log, notice it, and carry on once it is back', async ({
    page,
    bridge,
    restartBridge,
    screenReader: { speech, recordKeys, walkKeys, walkTo, keys },
  }) => {
    for (const line of ['the first line', 'the second line', 'the third line']) {
      await sayLine(bridge, line);
    }
    await openAndListen(page, speech);

    // Reading the log with the arrows.
    await recordKeys(keys.top);
    await walkTo(keys.nextLandmark, { words: 'Speech log' });
    await walkTo(pageKeys.down, { words: 'the first line' });

    // The bridge goes away and comes back (a restart): the loss is said, and so is the return.
    const restarted = await speech.record(
      async () => {
        const back = await restartBridge();
        await sayLine(back, 'said after the restart');
        await expect(page.getByText('said after the restart', { exact: true })).toBeVisible({
          timeout: 15_000,
        });
      },
      { firstWithin: 5000, quietFor: 2000, timeout: 40_000 },
    );
    expect(restarted).toSay([
      { words: 'Connection lost, reconnecting' },
      { words: 'Connected again.' },
    ]);
    expect(restarted).not.toSay({ words: 'said after the restart' });

    // Reading goes on where it was, through the lines before the loss to the new one.
    const rest = await walkKeys(pageKeys.down, { until: { words: 'said after the restart' } });
    expect(rest).toSayInOrder([
      { words: 'the second line' },
      { words: 'the third line' },
      { words: 'said after the restart' },
    ]);
  });
});
