// The Monitor opened on the screen reader's own machine, which hides the log's rows from the screen
// reader (docs/ROADMAP.md#m9-e2e-tests-, `monitor/hidden-log.spec.ts`;
// docs/usage/web-ui.md#accessibility-of-the-ui-itself). The UI under test hides it as it would on
// the bridge's machine (`localTest`); only the feedback loop itself needs the UI installed on the
// VM, which these tests only read.
import { getEntries, startSession } from '../../ui/api.js';
import {
  ANNOUNCEMENT,
  expect,
  localTest,
  installedTest,
  localRecordingTest,
  openAndListen,
  openAndRead,
  PAGE_LOAD,
} from '../harness/fixtures.js';
import { toBrowseMode } from '../harness/keys.js';
import { logRegion, logRows, sayLines } from '../harness/monitor.js';
import {
  namesElements,
  railLinks,
  readsWholePage,
  STATE,
  walksTabStops,
  type PageStructure,
} from '../harness/page-structure.js';
import { pageKeys } from '../harness/page-keys.js';
import { spoken } from '../harness/patterns.js';
import { dialog } from '../harness/ui.js';
import { expectChosen } from '../harness/chosen.js';

const WARNING = 'The live speech log is hidden from the screen reader.';
/** A line of the log that the screen reader must never say. */
const ROW = 'a row nobody may hear';

/** The texts of the main area up to the log, in order. */
const READING = [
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
  'whatever the screen reader reads here is recorded as new rows, without end',
  // Named in the banner too, before the toolbar's button.
  'Pause log',
  'to read what has arrived so far',
  'Accessibility statement: what you can do instead',
  'opens in new tab',
  'Records outside sessions',
  'Log actions',
  'Add marker',
  'Clear speech',
  'Pause log',
];

/**
 * The hidden Monitor with one row outside sessions: its texts, tab stops and buttons are the
 * Monitor's (monitor/structure.spec.ts) without anything inside the log, and with the warning.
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
  reading: [...READING, 'Speech log'],
  // The log is an application with a name and, here, no rows: JAWS's say all passes it.
  readingByJaws: READING,
  tabStops: [
    { role: 'button', name: 'Collapse sessions', say: [STATE.expanded] },
    { role: 'button', name: 'Clear all speech' },
    { role: 'button', name: 'Start a session' },
    {
      role: 'option',
      name: /^Records outside sessions/,
      say: ['Session to show', 'Records outside sessions'],
    },
    { role: 'link', name: 'Accessibility statement: what you can do instead (opens in new tab)' },
    // The toolbar's name is said on entering it, so only one way: not listed.
    { role: 'button', name: 'Add marker' },
    { role: 'button', name: 'Clear speech' },
    { role: 'button', name: 'Pause log' },
    // The log itself, to scroll it: none of its rows.
    { role: 'application', name: 'Speech log' },
  ],
  elements: {
    links: [
      ...railLinks('Monitor'),
      { name: 'Accessibility statement: what you can do instead (opens in new tab)' },
    ],
    buttons: [
      { name: 'Collapse sessions', states: ['expanded'] },
      { name: 'Clear all speech' },
      { name: 'Start a session' },
      { name: 'Add marker' },
      { name: 'Clear speech' },
      { name: 'Pause log' },
    ],
  },
};

/** A row in the log, for the tests of the whole page. */
const withRow = localTest.extend<{ row: void }>({
  row: [
    async ({ bridge }, use) => {
      await sayLines(bridge, [ROW]);
      await use();
    },
    { auto: true },
  ],
});

withRow(
  'the warning that the log is hidden is read before the log',
  async ({ page, screenReader: { speech, recordKeys, keys } }) => {
    // Say all, not the reading after loading: JAWS doesn't read the page by itself.
    const loaded = await openAndRead(page, speech, recordKeys, keys);
    await expect(page.getByRole('note')).toContainText(WARNING);
    await expect(logRows(page).filter({ hasText: ROW })).toBeVisible();
    expect(loaded).toSayInOrder([{ words: WARNING }, { words: 'Log actions' }]);
    expect(loaded).not.toSay({ words: ROW });
  },
);

withRow(
  'reading the whole page gives no row of the log, and the warning',
  readsWholePage(hiddenMonitor),
);
withRow('Tab reaches the log, and no row of it', walksTabStops(hiddenMonitor));
withRow('the elements list has no row of the log', namesElements(hiddenMonitor));

withRow(
  'the table keys find no table, and a click on a row says nothing of it',
  async ({ page, screenReader: { speech, recordKeys, keys } }) => {
    await openAndListen(page, speech);

    await recordKeys(keys.top);
    const table = await recordKeys(keys.nextTable);
    expect(table).not.toSay([{ words: ROW }, { words: 'Spoken text' }]);

    const row = logRows(page).filter({ hasText: ROW });
    const clicked = await speech.record(() => row.click(), ANNOUNCEMENT);
    expect(clicked).not.toSay({ words: ROW });
    // The click focuses the log itself, which says nothing of its rows.
    await expect(page.getByRole('application', { name: 'Speech log' })).toBeFocused();
  },
);

localTest(
  'the toolbar adds a marker, and the sessions list shows another log',
  async ({ page, bridge, screenReader: { speech, recordKeys, walkTo, keys } }) => {
    await sayLines(bridge, ['a line outside']);
    const session = await startSession(bridge, 'checkout test');
    await sayLines(bridge, ['a line of the checkout test']);
    await openAndListen(page, speech);

    // The marker, from the toolbar: the log's heading, then Tab.
    await recordKeys(keys.top);
    await walkTo(keys.nextHeadingAt(2), { words: 'checkout test' }, { max: 2 });
    const toolbar = await recordKeys(pageKeys.tab);
    expect(toolbar).toSay({ words: 'Add marker' });
    await recordKeys(pageKeys.enter);
    const label = page.getByRole('textbox', { name: 'Label' });
    await expect(label).toBeFocused();
    await speech.record(() => label.fill('step 3'));
    // What the returning focus says is log-actions.spec.ts's; here only that it returns.
    await recordKeys(pageKeys.enter);
    await expect(dialog(page)).toBeHidden();
    await expect(page.getByRole('button', { name: 'Add marker', exact: true })).toBeFocused();
    expect(await getEntries(bridge)).toContainEqual(
      expect.objectContaining({ kind: 'marker', text: 'step 3', sessionId: session.id }),
    );

    // The speech outside sessions, from the list: back with Shift+Tab, past the warning's link, to
    // its selected option, the live session (focus mode), then the arrows and Enter.
    await walkTo(pageKeys.shiftTab, { words: 'checkout test' }, { max: 2 });
    // The live session first, then the pinned "Records outside sessions".
    const outside = page
      .getByRole('listbox', { name: 'Session to show' })
      .getByRole('option', { name: /^Records outside sessions/ });
    await recordKeys(pageKeys.down);
    await expect(outside).toBeFocused();
    const chosen = await recordKeys(pageKeys.enter);
    expectChosen(chosen, keys);
    await expect(outside).toHaveAttribute('aria-selected', 'true');
    await expect(
      page.getByRole('heading', { level: 2, name: 'Records outside sessions' }),
    ).toBeVisible();
  },
);

// No feedback loop: with the Monitor open and idle, the screen reader falls silent and the log
// stops growing.
installedTest(
  'no feedback loop with the Monitor open and idle',
  async ({ page, screenReader: { speech } }) => {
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

// The other half: what the screen reader says comes back into this log, which only grows behind the
// pause, so reading it to its end does end (monitor/exposed-log.spec.ts shows that it doesn't
// without the pause).
localRecordingTest(
  'a paused log is read to its end, though the reading is recorded',
  async ({ page, screenReader: { speech, recordKeys, walkTo, keys } }) => {
    localRecordingTest.setTimeout(180_000);
    await speech.mark('the row to find');
    await openAndListen(page, speech);
    await recordKeys(keys.top);
    await walkTo(pageKeys.tab, { words: 'Pause log' });
    // The button's new name is all that says that the log is paused.
    const pressed = await recordKeys(pageKeys.space);
    await expect(page.getByRole('button', { name: 'Resume log' })).toBeFocused();
    expect(pressed).toSay({ words: 'Resume log' });
    await expect(logRegion(page)).toBeVisible();
    const rows = await logRows(page).count();

    // The toolbar switched the screen reader to focus mode, where the next two keys don't read the page.
    await toBrowseMode({ recordKeys });
    await recordKeys(keys.top);
    // Rejects if the reading goes on until the timeout.
    const read = await recordKeys(keys.sayAll, { ...PAGE_LOAD, timeout: 120_000 });
    expect(read).toSay(spoken('Marker: the row to find'));
    expect(await logRows(page).count()).toBe(rows);
    await expect(page.getByText(/^Log paused\. [1-9]\d* new entr/)).toBeVisible();
  },
);
