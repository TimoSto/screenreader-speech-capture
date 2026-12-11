// The Monitor opened on the screen reader's own machine, which hides the log's rows from the screen
// reader (docs/ROADMAP.md#m9-e2e-tests-, `monitor/hidden-log.spec.ts`;
// docs/usage/web-ui.md#accessibility-of-the-ui-itself). The UI under test hides it as it would on
// the bridge's machine (`hiddenTest`); only the feedback loop itself needs the UI installed on the
// VM, which these tests only read.
import type { Page } from '@playwright/test';
import type { BridgeProcess } from '../../support/bridge-process.js';
import { speak } from '../../support/voice.js';
import { getEntries, startSession, waitForSpeech } from '../../ui/api.js';
import { expect, hiddenTest, installedTest, openAndListen } from '../harness/fixtures.js';
import { nvda } from '../harness/nvda.js';
import {
  namesElements,
  railLinks,
  readsWholePage,
  STATE,
  walksTabStops,
  type PageStructure,
} from '../harness/page-structure.js';

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** `text` as words of its own, with any whitespace between them. */
const words = (text: string): RegExp =>
  new RegExp(
    `(?<![\\w-])${text.trim().split(/\s+/).map(escapeRegExp).join('\\s+')}(?![\\w-])`,
    'i',
  );

const WARNING = 'The speech log is hidden from the screen reader.';
/** A line of the log that the screen reader must never say. */
const ROW = 'a row nobody may hear';

const logRows = (page: Page) => page.locator('.scroll tbody tr');

/** The bridge under test records each line, in order. */
async function sayLines(bridge: BridgeProcess, lines: readonly string[]) {
  for (const line of lines) {
    await speak(bridge.tcpPort, [line]);
    await waitForSpeech(bridge, line);
  }
}

/**
 * The hidden Monitor with one row outside sessions: its texts, tab stops and buttons are the
 * Monitor's (monitor/structure.spec.ts) without anything of the log, and with the warning.
 */
const hiddenMonitor: PageStructure = {
  path: './',
  name: 'Monitor',
  heading: 'Monitor',
  landmarks: ['Sessions'],
  sections: [
    { name: 'Sessions', level: 2 },
    { name: 'Records outside sessions', level: 2 },
  ],
  reading: [
    'Monitor',
    'Collapse sessions',
    'Sessions',
    'Clear all speech',
    'Start a session',
    'No sessions in the buffer',
    'Start one with the play button',
    'Session to show',
    'Records outside sessions',
    'Speech captured while no session was running',
    WARNING,
    "This page is opened on the bridge's own machine (loopback or its own network address)",
    'the screen reader would read new rows aloud and they would be recorded again',
    'Open the UI from another machine to read the log with a screen reader',
    'Records outside sessions',
    'Log actions',
    'Add marker',
    'Clear speech',
  ],
  // No "Speech log" region: the hidden log takes no focus.
  tabStops: [
    { role: 'button', name: 'Collapse sessions', say: [STATE.expanded] },
    { role: 'button', name: 'Clear all speech' },
    { role: 'button', name: 'Start a session' },
    {
      role: 'option',
      name: /^Records outside sessions/,
      say: ['Session to show', 'Records outside sessions'],
    },
    // The toolbar's name is said on entering it, so only one way: not listed.
    { role: 'button', name: 'Add marker' },
    { role: 'button', name: 'Clear speech' },
  ],
  elements: {
    links: railLinks('Monitor'),
    buttons: [
      { name: 'Collapse sessions', states: ['expanded'] },
      { name: 'Clear all speech' },
      { name: 'Start a session' },
      { name: 'Add marker' },
      { name: 'Clear speech' },
    ],
  },
};

/** A row in the log, for the tests of the whole page. */
const withRow = hiddenTest.extend<{ row: void }>({
  row: [
    async ({ bridge }, use) => {
      await sayLines(bridge, [ROW]);
      await use();
    },
    { auto: true },
  ],
});

withRow('the warning that the log is hidden is read before the log', async ({ page, speech }) => {
  const loaded = await openAndListen(page, speech);
  await expect(page.getByRole('note')).toContainText(WARNING);
  await expect(logRows(page).filter({ hasText: ROW })).toBeVisible();
  const warning = loaded.text.search(words(WARNING));
  expect(warning, 'the warning is read').toBeGreaterThanOrEqual(0);
  expect(loaded.text.slice(warning)).toMatch(words('Log actions'));
  expect(loaded.text).not.toMatch(words(ROW));
});

withRow(
  'reading the whole page gives no row of the log, and the warning',
  readsWholePage(hiddenMonitor),
);
withRow('Tab reaches no row of the log, and the log takes no focus', walksTabStops(hiddenMonitor));
withRow('the elements list has no row of the log', namesElements(hiddenMonitor));

withRow(
  'the table keys find no table, and a click on a row says nothing of it',
  async ({ page, speech, recordKeys }) => {
    await openAndListen(page, speech);

    await recordKeys(nvda.top);
    const table = await recordKeys(nvda.nextTable);
    expect(table.text).not.toMatch(words(ROW));
    expect(table.text).not.toMatch(words('Spoken text'));

    const row = logRows(page).filter({ hasText: ROW });
    const clicked = await speech.record(() => row.click(), { firstWithin: 3000, quietFor: 1500 });
    expect(clicked.text).not.toMatch(words(ROW));
    // The log lets go of the focus a click gives it.
    await expect(page.locator('.scroll')).not.toBeFocused();
  },
);

hiddenTest(
  'the toolbar adds a marker, and the sessions list shows another log',
  async ({ page, speech, bridge, recordKeys, walkKeys }) => {
    await sayLines(bridge, ['a line outside']);
    const session = await startSession(bridge, 'checkout test');
    await sayLines(bridge, ['a line of the checkout test']);
    await openAndListen(page, speech);

    // The marker, from the toolbar: the log's heading, then Tab.
    await recordKeys(nvda.top);
    await walkKeys(nvda.nextHeadingAt(2), { until: /\bcheckout test\b/i, max: 2 });
    const toolbar = await recordKeys(nvda.tab);
    expect(toolbar.text).toMatch(words('Add marker'));
    await recordKeys(nvda.enter, { quietFor: 1500 });
    const label = page.getByRole('textbox', { name: 'Label' });
    await expect(label).toBeFocused();
    await speech.record(() => label.fill('step 3'));
    // What the returning focus says is log-actions.spec.ts's; here only that it returns.
    await recordKeys(nvda.enter, { quietFor: 1500 });
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Add marker', exact: true })).toBeFocused();
    expect(await getEntries(bridge)).toContainEqual(
      expect.objectContaining({ kind: 'marker', text: 'step 3', sessionId: session.id }),
    );

    // The speech outside sessions, from the list: back with Shift+Tab to its selected option, the
    // live session (focus mode), then the arrows and Enter.
    const back = await recordKeys(nvda.shiftTab);
    expect(back.text).toMatch(words('checkout test'));
    // The live session first, then the pinned "Records outside sessions".
    const outside = page
      .getByRole('listbox', { name: 'Session to show' })
      .getByRole('option', { name: /^Records outside sessions/ });
    await recordKeys(nvda.down);
    await expect(outside).toBeFocused();
    const chosen = await recordKeys(nvda.enter);
    expect(chosen.text).toMatch(/(?<!\bnot )\bselected\b/i);
    await expect(outside).toHaveAttribute('aria-selected', 'true');
    await expect(
      page.getByRole('heading', { level: 2, name: 'Records outside sessions' }),
    ).toBeVisible();
  },
);

installedTest(
  'no feedback loop: with the Monitor open and idle, the screen reader falls silent and the log stops growing',
  async ({ page, speech }) => {
    // The UI the VM's bridge serves itself: reading it is recorded by the same bridge.
    await openAndListen(page, speech);
    await expect(page.getByRole('note')).toContainText(WARNING);
    const rows = await logRows(page).count();

    const idle = await speech.record(() => page.waitForTimeout(5000), {
      firstWithin: 6000,
      quietFor: 1500,
    });
    expect(idle.text).toBe('');
    expect(await logRows(page).count()).toBe(rows);
  },
);
