// Whole tasks by keyboard and speech alone (docs/ROADMAP.md#m9-e2e-tests-, `workflows.spec.ts`).
// Each test is one task from its start to its end, with only the keys a screen reader user presses
// and what NVDA says; the page is checked where speech can't tell. Typing a value isn't what is
// tested: a field is filled through the browser once the screen reader has reached it. What the
// single steps say in detail is in the specs of their pages.
import type { Page } from '@playwright/test';
import type {
  NativeInputFixtures,
  SpeechCapture,
} from '@screenreader-speech-capture/client/playwright';
import type { BridgeProcess } from '../support/bridge-process.js';
import { freePort } from '../support/ui-server.js';
import { speak } from '../support/voice.js';
import { getConfig, listSessions, waitForSpeech } from '../ui/api.js';
import { expect, openAndListen, stubbedTest, test } from './harness/fixtures.js';
import { testAddress } from './harness/environment.js';
import { nvda } from './harness/nvda.js';
import { numbered } from './harness/patterns.js';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');
const status = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });

/** The fixtures that press keys. */
type Keys = Pick<NativeInputFixtures, 'recordKeys' | 'walkKeys'>;

/** From the top, the landmark key until `landmark`, then `Tab` until `until`; that `Tab`. */
async function tabIn({ recordKeys, walkKeys }: Keys, landmark: RegExp, until: RegExp, max = 8) {
  await recordKeys(nvda.top);
  await walkKeys(nvda.nextLandmark, { until: landmark, max: 8 });
  const tabs = await walkKeys(nvda.tab, { until, max });
  return tabs.at(-1)!;
}

/** From the top, `Tab` until `until`; returns that `Tab`. */
async function tabTo({ recordKeys, walkKeys }: Keys, until: RegExp, max = 12) {
  await recordKeys(nvda.top);
  const tabs = await walkKeys(nvda.tab, { until, max });
  return tabs.at(-1)!;
}

/** `Enter` on a link to another page: what is said until the new page has been read. */
async function follow({ recordKeys }: Keys, page: Page, url: RegExp) {
  const followed = await recordKeys(nvda.enter, { firstWithin: 5000, quietFor: 3000 });
  await expect(page).toHaveURL(url);
  return followed;
}

/** Opens the dialog of the focused button with `Enter`, and returns what that says. */
async function openDialog({ recordKeys }: Keys, page: Page) {
  const opened = await recordKeys(nvda.enter, { quietFor: 1500 });
  await expect(dialog(page)).toBeVisible();
  return opened;
}

/** From Cancel, which has the focus when a dialog opens, to its confirm button, and `Enter`. */
async function confirm({ recordKeys, walkKeys }: Keys, label: string) {
  await walkKeys(nvda.tab, { until: new RegExp(`^\\s*${label}\\b`, 'i'), max: 2 });
  return recordKeys(nvda.enter, { quietFor: 2000 });
}

stubbedTest(
  'first setup: find what is missing on the check, follow its help, run the speech test',
  async ({ page, speech, stub, recordKeys, walkKeys }) => {
    const keys = { recordKeys, walkKeys };
    // The stub's VM is set up but for the screen reader's voice: none has connected.
    await openAndListen(page, speech, './setup');

    // What is missing: reading the check's rows with the arrows, one hasn't anything yet.
    await recordKeys(nvda.top);
    await walkKeys(nvda.nextHeadingAt(2), { until: /\bStatus\b/i, max: 1 });
    const rows = await walkKeys(nvda.down, { until: /\bNone yet\b/i, max: 12 });
    expect(rows.slice(-2)).toSayInOrder([
      { words: 'Voice connected' },
      { words: 'None yet: the voice connects with its first words' },
    ]);

    // Its help, the link that names the row: the steps for the screen reader.
    const help = await tabIn(keys, /^Status\b/i, /\bhelp for Voice connected\b/i);
    expect(help).toSay({ words: 'Select the voice (help for Voice connected)' });
    const steps = await follow(keys, page, /\/setup\/instructions#screen-reader-heading$/);
    expect(steps).toSay({ words: 'Screen reader' });
    const nvdaSteps = await walkKeys(nvda.down, { until: /\bOpen the NVDA menu\b/i, max: 12 });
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
    await recordKeys(nvda.back, { firstWithin: 5000, quietFor: 3000 });
    await expect(page).toHaveURL(/\/setup$/);
    await tabIn(keys, /^Status\b/i, /\bCheck again\b/i);
    await recordKeys(nvda.enter, { quietFor: 1500 });
    await recordKeys(nvda.top);
    await walkKeys(nvda.nextHeadingAt(2), { until: /\bStatus\b/i, max: 1 });
    // NVDA reads the voice's name "sscEnglish" as two words (recorded on the VM).
    const found = await walkKeys(nvda.down, { until: /\b1 connection\b/i, max: 12 });
    expect(found.at(-1)!).toSay(/\b1 connection \(voice ssc\s*English\)/i);

    // And the speech test: listening, then the voice's speech arrives.
    await recordKeys(nvda.top);
    await walkKeys(nvda.nextLandmark, { until: /^Speech test\b/i, max: 8 });
    const listen = await recordKeys(nvda.tab);
    expect(listen).toSay({ words: 'Listen' });
    const listening = await speech.record(
      async () => {
        await recordKeys(nvda.enter);
        await expect(status(page, 'Listening.')).toBeVisible();
      },
      { firstWithin: 3000, quietFor: 1500 },
    );
    expect(listening).toSay({ words: 'Listening.' });
    const heard = await speech.record(
      async () => {
        stub.say('Window title of the test');
        await expect(status(page, 'Speech arrived.')).toBeVisible();
      },
      { firstWithin: 3000, quietFor: 1500 },
    );
    expect(heard).toSay({ words: 'Speech arrived.' });
  },
);

/** The bridge under test records `line`, in the current session if one runs. */
async function sayLine(bridge: BridgeProcess, line: string) {
  await speak(bridge.tcpPort, [line]);
  await waitForSpeech(bridge, line);
}

/**
 * To the log toolbar's first button: the heading key to the log's `heading`, then `Tab`, which
 * says the toolbar's name.
 */
async function tabToToolbar({ recordKeys, walkKeys }: Keys, heading: RegExp) {
  await recordKeys(nvda.top);
  await walkKeys(nvda.nextHeadingAt(2), { until: heading, max: 2 });
  const tab = await recordKeys(nvda.tab);
  expect(tab).toSay({ words: 'Log actions' });
  return tab;
}

/**
 * Adds a marker with `label` from the focused Add marker. Afterwards the focus is back on it, and
 * NVDA is in focus mode: Escape returns to browse mode.
 */
async function addMarker(
  keys: Keys,
  page: Page,
  speech: Pick<SpeechCapture, 'record'>,
  label: string,
) {
  await expect(button(page, 'Add marker')).toBeFocused();
  await openDialog(keys, page);
  await speech.record(() => page.getByRole('textbox', { name: 'Label' }).fill(label));
  await keys.recordKeys(nvda.enter, { quietFor: 1500 });
  await expect(dialog(page)).toBeHidden();
  await expect(button(page, 'Add marker')).toBeFocused();
}

test('explore a page by hand: start a session, add markers, read the log, end it, find it again and delete it', async ({
  page,
  speech,
  bridge,
  recordKeys,
  walkKeys,
}) => {
  const keys = { recordKeys, walkKeys };
  await openAndListen(page, speech);

  // Start a session from the sessions pane.
  await tabIn(keys, /^Sessions\b/i, /\bStart a session\b/i, 4);
  const opened = await openDialog(keys, page);
  expect(opened).toSay({ words: 'Start a session' });
  await speech.record(() => page.getByRole('textbox', { name: 'Name' }).fill('explore test'));
  const started = await recordKeys(nvda.enter, { quietFor: 1500 });
  const { currentId: id } = await listSessions(bridge);
  expect(id).not.toBeNull();
  expect(started).toSay(numbered('End session', id!));
  const heading = numbered('explore test', id!);

  // The screen reader on the page under test speaks; markers split the steps.
  const first = await tabToToolbar(keys, heading);
  expect(first).toSay({ words: 'Add marker' });
  await addMarker(keys, page, speech, 'step 1');
  await sayLine(bridge, 'the first step speaks');
  await addMarker(keys, page, speech, 'step 2');
  await sayLine(bridge, 'the second step speaks');

  // Read the log with the arrows, in browse mode: markers and lines, in their order.
  await recordKeys(nvda.escape);
  await recordKeys(nvda.top);
  await walkKeys(nvda.nextLandmark, { until: /\bSpeech log\b/i, max: 6 });
  const read = await walkKeys(nvda.down, { until: /\bthe second step speaks\b/i, max: 20 });
  expect(read).toSayInOrder([
    'Marker: step 1',
    'the first step speaks',
    'Marker: step 2',
    'the second step speaks',
  ]);

  // End it: the focus goes back to Start a session.
  await tabIn(keys, /^Sessions\b/i, /\bEnd session\b/i, 4);
  const asked = await openDialog(keys, page);
  expect(asked).toSay(numbered('End session', id!));
  const ended = await confirm(keys, 'End session');
  expect(ended).toSay({ words: 'Start a session' });
  await expect(button(page, 'Start a session')).toBeFocused();

  // Find it again in the list: still the one shown, no longer live.
  const listed = await tabIn(keys, /^Sessions\b/i, /\bSession to show\b/i, 5);
  expect(listed).toSay({ words: 'explore test' });
  expect(listed).not.toSay({ words: 'live' });
  await expect(page.getByRole('option', { name: /^explore test\b/, selected: true })).toBeFocused();

  // And delete it from its log's toolbar. Escape leaves the list's focus mode first.
  await recordKeys(nvda.escape);
  const del = await tabToToolbar(keys, heading);
  expect(del).toSay({ words: 'Delete session' });
  const deleting = await openDialog(keys, page);
  expect(deleting).toSay([{ words: 'Delete session?' }, heading]);
  const deleted = await confirm(keys, 'Delete');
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

  test("change the TCP port and add the new voice's command: save, read what waits for a restart, restart, check again", async ({
    page,
    speech,
    bridge,
    restartBridge,
    recordKeys,
    walkKeys,
  }) => {
    const keys = { recordKeys, walkKeys };
    const oldPort = bridge.tcpPort;
    const newPort = await freePort('127.0.0.1');
    await openAndListen(page, speech, './settings');

    // The field, its value, and a new one saved with Enter.
    const field = await tabTo(keys, /\bTCP port\b/i);
    expect(field).toSay({ words: String(oldPort) });
    await speech.record(() =>
      page.getByRole('textbox', { name: 'TCP port' }).fill(String(newPort)),
    );
    const saved = await recordKeys(nvda.enter, { quietFor: 1500 });
    expect(saved).toSay({ words: 'Saved. Restart the bridge to apply.' });
    expect((await getConfig(bridge, 'saved')).tcp.port).toBe(newPort);

    // What waits for the restart: the box's heading, and its line for the port. Escape leaves the
    // field's focus mode, so the heading key isn't typed into it.
    await recordKeys(nvda.escape);
    await recordKeys(nvda.top);
    await walkKeys(nvda.nextHeadingAt(2), { until: /\b1 change waits for a restart\b/i, max: 1 });
    const pending = await walkKeys(nvda.down, { until: /\bCheck again\b/i, max: 10 });
    expect(pending).toSay(
      new RegExp(`TCP port:\\s+${oldPort}\\s+(?:→|right arrow)?\\s*${newPort}`),
    );

    // The restart, then Check again: nothing waits any more.
    await restartBridge();
    const checked = await recordKeys(nvda.enter, { quietFor: 1500 });
    expect(checked).toSay({ words: 'No changes wait for a restart.' });

    // The voice for the new port: the instructions' command, read and copied.
    await tabTo(keys, /^\s*Setup\b/i);
    await follow(keys, page, /\/setup$/);
    await tabTo(keys, /\bInstructions\b/i);
    await follow(keys, page, /\/setup\/instructions$/);
    await recordKeys(nvda.top);
    await walkKeys(nvda.nextHeading, { until: /\bSocket voice\b/i, max: 8 });
    const command = await walkKeys(nvda.down, { until: /\badd-voice\b/i, max: 12 });
    expect(command.at(-1)!).toSay({ words: String(newPort) });
    expect(command.at(-1)!).not.toSay({ words: String(oldPort) });
    await walkKeys(nvda.tab, { until: /\bCopy the voice commands\b/i, max: 4 });
    const copied = await recordKeys(nvda.enter, { quietFor: 1500 });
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
    speech,
    bridge,
    restartBridge,
    recordKeys,
    walkKeys,
  }) => {
    for (const line of ['the first line', 'the second line', 'the third line']) {
      await sayLine(bridge, line);
    }
    await openAndListen(page, speech);

    // Reading the log with the arrows.
    await recordKeys(nvda.top);
    await walkKeys(nvda.nextLandmark, { until: /\bSpeech log\b/i, max: 6 });
    await walkKeys(nvda.down, { until: /\bthe first line\b/i, max: 8 });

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
    const rest = await walkKeys(nvda.down, { until: /\bsaid after the restart\b/i, max: 12 });
    expect(rest).toSayInOrder([
      { words: 'the second line' },
      { words: 'the third line' },
      { words: 'said after the restart' },
    ]);
  });
});
