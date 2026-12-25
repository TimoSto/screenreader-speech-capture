// The log's toolbar: adding a marker, clearing the speech and deleting a session
// (docs/ROADMAP.md#m9-e2e-tests-, `monitor/log-actions.spec.ts`). The sessions and speech are the
// bridge under test's; only a refusal needs the stub.
import type { SayPattern } from '@screenreader-speech-capture/client/playwright';
import type { SessionDto } from '@screenreader-speech-capture/shared';
import type { BridgeProcess } from '../../support/bridge-process.js';
import { endSession, getEntries, listSessions, startSession } from '../../ui/api.js';
import { expect, openAndListen, stubbedTest, test } from '../harness/fixtures.js';
import type { Keys } from '../harness/keys.js';
import {
  confirm,
  labelField,
  logHeading,
  logToolbar,
  openDialog,
  sayLine,
  tabToToolbar,
} from '../harness/monitor.js';
import { STATE } from '../harness/page-structure.js';
import { numbered } from '../harness/patterns.js';
import { button, dialog } from '../harness/ui.js';
import { pageKeys } from '../harness/page-keys.js';

// Without its quotes around "step 3", which depend on NVDA's punctuation level.
const LABEL_HELP = 'Shows in the log as a row of its own, for example';
const CLEAR_CONSEQUENCE = 'The session keeps running. This cannot be undone.';
const DELETE_CONSEQUENCE = 'and its speech are removed from the bridge. This cannot be undone.';
const REFUSAL = 'The bridge is shutting down';

/** The log's heading without sessions, or while it shows the speech outside them. */
const OUTSIDE: SayPattern = { words: 'Records outside sessions' };

/** From the toolbar's first button, every `Tab` up to the log: what the toolbar's stops say. */
async function toolbarStops(keys: Keys, heading: SayPattern) {
  const first = await tabToToolbar(keys, heading);
  const log = await keys.walkTo(pageKeys.tab, { words: 'Speech log' }, { max: 4 });
  return [first, ...log.steps];
}

/** A session with one entry, ended if `ended`. */
async function sessionWithEntry(
  bridge: BridgeProcess,
  name: string,
  { ended = false } = {},
): Promise<SessionDto> {
  const session = await startSession(bridge, name);
  await sayLine(bridge, `a line of ${name}`);
  if (ended) await endSession(bridge);
  return session;
}

// The toolbar says its name and each button its own; Clear speech is unavailable on an empty log.
test('the log toolbar and its buttons are named', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await openAndListen(page, speech);

  // Browse mode lists the button, unavailable. JAWS's button key skips an unavailable button (it
  // went round Collapse sessions, Start a session and Add marker): Tab and Shift+Tab below are
  // what reaches it there.
  if (keys.name === 'jaws') {
    test.info().annotations.push({
      type: 'not asserted',
      description: 'jaws: the button key reaching the unavailable Clear speech button',
    });
  } else {
    await recordKeys(keys.top);
    const listed = await walkTo(keys.nextButton, { words: 'Clear speech' });
    expect(listed).toSay(STATE.unavailable);
  }

  // Tab passes it.
  const first = await tabToToolbar({ recordKeys, walkTo, keys }, OUTSIDE);
  expect(first).toSay({ words: 'Add marker' });
  const past = await recordKeys(pageKeys.tab);
  expect(past).toSay({ words: 'Pause log' });
  expect(past).not.toSay({ words: 'Clear speech' });

  // With speech in the log, it is there, and available.
  await sayLine(bridge, 'something to clear');
  await expect(button(page, 'Clear speech')).not.toHaveAttribute('disabled');
  const back = await recordKeys(pageKeys.shiftTab);
  expect(back).toSay({ words: 'Clear speech' });
  expect(back).not.toSay(STATE.unavailable);
  await expect(button(page, 'Clear speech')).toBeFocused();
});

test("actions a scope doesn't have aren't there", async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await sayLine(bridge, 'a line outside');
  const ended = await sessionWithEntry(bridge, 'older test', { ended: true });
  const live = await sessionWithEntry(bridge, 'live test');

  // The live session: a marker, clearing and the pause, no delete.
  await openAndListen(page, speech);
  const shown = await toolbarStops({ recordKeys, walkTo, keys }, numbered('live test', live.id));
  expect(shown).toSay([{ words: 'Add marker' }, { words: 'Clear speech' }, { words: 'Pause log' }]);
  expect(shown).not.toSay({ words: 'Delete session' });
  await expect(logToolbar(page).getByRole('button')).toHaveCount(3);

  // An ended session: only delete.
  await openAndListen(page, speech, `./?session=${ended.id}`);
  const old = await toolbarStops({ recordKeys, walkTo, keys }, numbered('older test', ended.id));
  expect(old).toSay({ words: 'Delete session' });
  expect(old).not.toSay([
    { words: 'Add marker' },
    { words: 'Clear speech' },
    { words: 'Pause log' },
  ]);
  await expect(logToolbar(page).getByRole('button')).toHaveCount(1);

  // The speech outside while a session runs: a marker would land in the session, so only clearing and the pause.
  await openAndListen(page, speech, './?session=none');
  const outside = await toolbarStops({ recordKeys, walkTo, keys }, OUTSIDE);
  expect(outside).toSay({ words: 'Clear speech' });
  expect(outside).not.toSay([{ words: 'Add marker' }, { words: 'Delete session' }]);
  await expect(logToolbar(page).getByRole('button')).toHaveCount(2);
});

// Add marker opens a dialog with its title and the help of its required label; an empty label is
// heard; the focus returns.
test('the Add marker dialog', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await openAndListen(page, speech);
  await tabToToolbar({ recordKeys, walkTo, keys }, OUTSIDE);

  const opened = await openDialog({ recordKeys, walkTo, keys }, page);
  expect(opened).toSay([{ words: 'Add a marker' }, { words: 'Label' }, { words: LABEL_HELP }]);
  await expect(labelField(page)).toBeFocused();
  // Required is a state; NVDA's word for it is its own, so it is checked in the page.
  await expect(labelField(page)).toHaveAttribute('required');

  // Enter in the empty field confirms the dialog, which refuses it.
  const refused = await recordKeys(pageKeys.enter);
  expect(refused).toSay({ words: 'Enter a label.' });
  await expect(labelField(page)).toBeFocused();
  await expect(dialog(page)).toBeVisible();

  // Typing isn't what is tested: filled through the browser, then confirmed with Enter.
  await speech.record(() => labelField(page).fill('step 3'));
  const added = await recordKeys(pageKeys.enter);
  await expect(dialog(page)).toBeHidden();
  expect(added).toSay({ words: 'Add marker' });
  await expect(button(page, 'Add marker')).toBeFocused();
  expect(await getEntries(bridge)).toMatchObject([{ kind: 'marker', text: 'step 3' }]);
});

stubbedTest(
  'a refused marker is heard, and the dialog keeps the label',
  async ({ page, stub, screenReader: { speech, recordKeys, walkTo, keys } }) => {
    stub.refuse('POST /markers', 'SERVICE_UNAVAILABLE', REFUSAL);
    await openAndListen(page, speech, './');
    await tabToToolbar({ recordKeys, walkTo, keys }, OUTSIDE);
    await openDialog({ recordKeys, walkTo, keys }, page);
    await speech.record(() => labelField(page).fill('step 3'));

    const refused = await recordKeys(pageKeys.enter);
    expect(refused).toSay({ words: REFUSAL });
    await expect(dialog(page)).toBeVisible();
    await expect(labelField(page)).toHaveValue('step 3');
  },
);

// Clear speech says which session and that it can't be undone; the focus isn't lost when the button
// becomes unavailable.
test('the Clear speech dialog', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  const session = await sessionWithEntry(bridge, 'checkout test');
  await openAndListen(page, speech);
  await tabToToolbar({ recordKeys, walkTo, keys }, numbered('checkout test', session.id));
  await walkTo(pageKeys.tab, { words: 'Clear speech' }, { max: 1 });

  const asked = await openDialog({ recordKeys, walkTo, keys }, page);
  expect(asked).toSay([
    { words: 'Clear speech?' },
    numbered('checkout test', session.id),
    { words: CLEAR_CONSEQUENCE },
  ]);

  // The log's heading takes the focus, and says which log was cleared.
  const cleared = await confirm({ recordKeys, walkTo, keys }, 'Clear');
  await expect(dialog(page)).toBeHidden();
  await expect(button(page, 'Clear speech')).toHaveAttribute('disabled');
  expect(await getEntries(bridge)).toEqual([]);
  await expect(logHeading(page, `checkout test #${session.id}`)).toBeFocused();
  // Said after the focus: with JAWS, the message was added because the heading was missed (#1022).
  expect(cleared).toSay({ words: 'Speech cleared.' });
  expect(cleared).toSay(numbered('checkout test', session.id));
});

// Delete session says which session and that it can't be undone; afterwards the log shown is heard
// and the focus isn't lost.
test('the Delete session dialog', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  const older = await sessionWithEntry(bridge, 'older test', { ended: true });
  const live = await sessionWithEntry(bridge, 'live test');
  await openAndListen(page, speech, `./?session=${older.id}`);
  await tabToToolbar({ recordKeys, walkTo, keys }, numbered('older test', older.id));

  const asked = await openDialog({ recordKeys, walkTo, keys }, page);
  expect(asked).toSay([
    { words: 'Delete session?' },
    numbered('older test', older.id),
    { words: DELETE_CONSEQUENCE },
  ]);

  // The log goes on to the live session, which can't be deleted: the button goes away.
  const deleted = await confirm({ recordKeys, walkTo, keys }, 'Delete');
  await expect(dialog(page)).toBeHidden();
  await expect(logHeading(page, `live test #${live.id}`)).toBeVisible();
  await expect(button(page, 'Delete session')).toHaveCount(0);
  expect((await listSessions(bridge)).sessions.map((session) => session.id)).toEqual([live.id]);
  // The new log's heading takes the focus, and says which log is shown.
  await expect(logHeading(page, `live test #${live.id}`)).toBeFocused();
  expect(deleted).toSay([numbered('live test', live.id), { words: 'Session deleted.' }]);
});

stubbedTest(
  'a refused clear is heard in its dialog',
  async ({ page, stub, screenReader: { speech, recordKeys, walkTo, keys } }) => {
    stub.say('something to clear');
    stub.refuse('DELETE /speech', 'SERVICE_UNAVAILABLE', REFUSAL);
    await openAndListen(page, speech, './');
    await tabToToolbar({ recordKeys, walkTo, keys }, OUTSIDE);
    await walkTo(pageKeys.tab, { words: 'Clear speech' }, { max: 1 });
    await openDialog({ recordKeys, walkTo, keys }, page);

    const refused = await confirm({ recordKeys, walkTo, keys }, 'Clear');
    expect(refused).toSay({ words: REFUSAL });
    await expect(dialog(page)).toBeVisible();
  },
);

/** An ended session of the stub, with two entries it no longer has. */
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

stubbedTest(
  'a refused delete is heard in its dialog',
  async ({ page, stub, screenReader: { speech, recordKeys, walkTo, keys } }) => {
    stub.sessions = { sessions: [ENDED], currentId: null, outsideEntries: 0 };
    stub.refuse('DELETE /sessions', 'SERVICE_UNAVAILABLE', REFUSAL);
    await openAndListen(page, speech, `./?session=${ENDED.id}`);
    await tabToToolbar({ recordKeys, walkTo, keys }, numbered('checkout', ENDED.id));
    await openDialog({ recordKeys, walkTo, keys }, page);

    const refused = await confirm({ recordKeys, walkTo, keys }, 'Delete');
    expect(refused).toSay({ words: REFUSAL });
    await expect(dialog(page)).toBeVisible();
  },
);

test('Cancel in the clear and the delete dialog changes nothing and returns the focus', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  const older = await sessionWithEntry(bridge, 'older test', { ended: true });
  const live = await sessionWithEntry(bridge, 'live test');
  const before = await getEntries(bridge);

  /** Cancel has the focus when the dialog opens. */
  const cancel = async () => {
    await expect(button(page, 'Cancel')).toBeFocused();
    const cancelled = await recordKeys(pageKeys.enter);
    await expect(dialog(page)).toBeHidden();
    return cancelled;
  };

  await openAndListen(page, speech);
  await tabToToolbar({ recordKeys, walkTo, keys }, numbered('live test', live.id));
  await walkTo(pageKeys.tab, { words: 'Clear speech' }, { max: 1 });
  await openDialog({ recordKeys, walkTo, keys }, page);
  expect(await cancel()).toSay({ words: 'Clear speech' });
  await expect(button(page, 'Clear speech')).toBeFocused();

  await openAndListen(page, speech, `./?session=${older.id}`);
  await tabToToolbar({ recordKeys, walkTo, keys }, numbered('older test', older.id));
  await openDialog({ recordKeys, walkTo, keys }, page);
  expect(await cancel()).toSay({ words: 'Delete session' });
  await expect(button(page, 'Delete session')).toBeFocused();

  expect(await getEntries(bridge)).toEqual(before);
  expect((await listSessions(bridge)).sessions).toHaveLength(2);
});
