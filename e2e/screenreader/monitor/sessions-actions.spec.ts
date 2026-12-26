// Starting and ending a session from the sessions pane (docs/ROADMAP.md#m9-e2e-tests-,
// `monitor/sessions-actions.spec.ts`). The sessions are the bridge under test's; only a refusal
// needs the stub.
import type { SayPattern } from '@screenreader-speech-capture/client/playwright';
import { getEntries, listSessions, startSession } from '../../ui/api.js';
import { expect, openAndListen, stubbedTest, test } from '../harness/fixtures.js';
import { inOtherMode, notAsserted, tabIn, type Keys } from '../harness/keys.js';
import {
  confirm,
  liveSessionWithEntry,
  nameField,
  openDialog,
  runField,
} from '../harness/monitor.js';
import { numbered, spoken } from '../harness/patterns.js';
import { button, dialog } from '../harness/ui.js';
import { pageKeys } from '../harness/page-keys.js';

const RUN_HELP = 'Groups sessions, for example one run id per test run.';
const END_CONSEQUENCE = 'Speech captured after this belongs to no session.';
const DROP_CONSEQUENCE =
  'This session has no entries, so ending it deletes it. Its number is not reused.';

/** The texts of the page behind a dialog, which reading the dialog must not reach. */
const BEHIND = ['Session to show', 'Records outside sessions', 'Speech log', 'Log actions'];

/**
 * To the pane's start or end button the way a screen reader user gets there: the "Sessions"
 * landmark, then `Tab` past the buttons before it. Returns what the last `Tab` said.
 */
function tabToButton(keys: Keys, name: SayPattern) {
  return tabIn(keys, /^Sessions\b/, name, { max: 4 });
}

// Start a session opens a dialog that says its title and focuses the name; both fields are read
// with their help.
test('the Start a session dialog', async ({
  page,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await openAndListen(page, speech);
  await tabToButton({ recordKeys, walkTo, keys }, { words: 'Start a session' });

  const opened = await openDialog({ recordKeys, walkTo, keys }, page);
  expect(opened).toSay([{ words: 'Start a session' }, { words: 'Name' }]);
  await expect(nameField(page)).toBeFocused();
  // Required is a state; NVDA's word for it is its own, so it is checked in the page.
  await expect(nameField(page)).toBeEditable();
  await expect(nameField(page)).toHaveAttribute('required');

  const run = await recordKeys(pageKeys.tab);
  expect(run).toSay([spoken('Run (optional)'), spoken(RUN_HELP)]);
  await expect(runField(page)).toBeFocused();

  // Back on the name, which has no help: nothing is read for it but its name and state.
  const name = await recordKeys(pageKeys.shiftTab);
  expect(name).toSay({ words: 'Name' });
  expect(name).not.toSay([spoken(RUN_HELP), /\d+\s*(?:\/|slash)\s*\d+/]);
});

test('an empty name is heard, and no session starts', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await openAndListen(page, speech);
  await tabToButton({ recordKeys, walkTo, keys }, { words: 'Start a session' });
  await openDialog({ recordKeys, walkTo, keys }, page);

  // Enter in the empty field confirms the dialog, which refuses it.
  const refused = await recordKeys(pageKeys.enter);
  expect(refused).toSay({ words: 'Enter a name.' });
  await expect(nameField(page)).toBeFocused();
  await expect(dialog(page)).toBeVisible();
  expect((await listSessions(bridge)).sessions).toEqual([]);
});

stubbedTest(
  'a refusal of the bridge is heard, and the dialog keeps the name',
  async ({ page, stub, screenReader: { speech, recordKeys, walkTo, keys } }) => {
    const message = 'The bridge is shutting down';
    stub.refuse('POST /sessions', 'SERVICE_UNAVAILABLE', message);
    await openAndListen(page, speech, './');
    await tabToButton({ recordKeys, walkTo, keys }, { words: 'Start a session' });
    await openDialog({ recordKeys, walkTo, keys }, page);
    // Typing isn't what is tested: filled through the browser, then confirmed with Enter.
    await speech.record(() => nameField(page).fill('checkout test'));

    const refused = await recordKeys(pageKeys.enter);
    expect(refused).toSay({ words: message });
    await expect(dialog(page)).toBeVisible();
    await expect(nameField(page)).toHaveValue('checkout test');
  },
);

// After the start the focus is on End session with its number, and the session is in the list.
test('after starting a session', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await openAndListen(page, speech);
  await tabToButton({ recordKeys, walkTo, keys }, { words: 'Start a session' });
  await openDialog({ recordKeys, walkTo, keys }, page);
  await speech.record(() => nameField(page).fill('checkout test'));
  await recordKeys(pageKeys.tab);
  await speech.record(() => runField(page).fill('nightly-42'));

  const started = await recordKeys(pageKeys.enter);
  await expect(dialog(page)).toBeHidden();
  const list = await listSessions(bridge);
  const session = list.sessions.find((candidate) => candidate.id === list.currentId)!;
  expect(session).toMatchObject({ name: 'checkout test', run: 'nightly-42' });

  expect(started).toSay(numbered('End session', session.id));
  await expect(button(page, `End session #${session.id}`)).toBeFocused();
  await expect(
    page
      .getByRole('listbox', { name: 'Session to show' })
      .getByRole('option', { name: /^checkout test, live, run nightly-42\b/ }),
  ).toBeVisible();
});

test('ending asks with title and consequence; afterwards the focus is on Start a session', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  const session = await liveSessionWithEntry(bridge);
  await openAndListen(page, speech);
  await tabToButton({ recordKeys, walkTo, keys }, { words: 'End session' });

  const asked = await openDialog({ recordKeys, walkTo, keys }, page);
  expect(asked).toSay([numbered('End session', session.id), { words: END_CONSEQUENCE }]);

  // From Cancel, which has the focus first, to the confirm button.
  await walkTo(pageKeys.shiftTab, /^\s*(?:clickable\s+)?End session\b/, { max: 2 });
  const ended = await recordKeys(pageKeys.enter);
  expect(ended).toSay({ words: 'Start a session' });
  expect(ended).toSay({ words: 'Session ended.' });
  await expect(button(page, 'Start a session')).toBeFocused();
  expect((await listSessions(bridge)).currentId).toBeNull();
});

// Ending a session without entries asks to drop it; afterwards the focus is on Start a session.
test('ending a session without entries', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  const session = await startSession(bridge, 'empty test');
  await openAndListen(page, speech);
  await tabToButton({ recordKeys, walkTo, keys }, { words: 'End session' });

  const asked = await openDialog({ recordKeys, walkTo, keys }, page);
  expect(asked).toSay([numbered('Drop session', session.id), { words: DROP_CONSEQUENCE }]);

  await walkTo(pageKeys.shiftTab, /^\s*(?:clickable\s+)?End session\b/, { max: 2 });
  const ended = await recordKeys(pageKeys.enter);
  expect(ended).toSay({ words: 'Start a session' });
  expect(ended).toSay({ words: 'Session ended.' });
  await expect(button(page, 'Start a session')).toBeFocused();
  expect((await listSessions(bridge)).sessions).toEqual([]);
});

// Clear all speech leaves its button unavailable: the "Sessions" heading takes the focus.
test('the Clear all speech dialog', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  const session = await liveSessionWithEntry(bridge);
  await openAndListen(page, speech);
  await tabToButton({ recordKeys, walkTo, keys }, { words: 'Clear all speech' });

  const asked = await openDialog({ recordKeys, walkTo, keys }, page);
  expect(asked).toSay([
    { words: 'Clear all speech?' },
    { words: 'The running session stays, empty. This cannot be undone.' },
  ]);

  const cleared = await confirm({ recordKeys, walkTo, keys }, 'Clear all');
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Sessions', exact: true })).toBeFocused();
  expect(await getEntries(bridge)).toEqual([]);
  expect((await listSessions(bridge)).currentId).toBe(session.id);
  expect(cleared).toSay({ words: 'Sessions heading' });
  expect(cleared).toSay({ words: 'All speech cleared.' });
});

// Escape and Cancel close the start dialog, start nothing and return the focus; the page behind it
// is not read.
test('Escape and Cancel in the start dialog', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await openAndListen(page, speech);
  await tabToButton({ recordKeys, walkTo, keys }, { words: 'Start a session' });
  const start = button(page, 'Start a session');

  // Reading the open dialog from its top in browse mode stays in it. JAWS leaves forms mode only with
  // Escape, which may close the dialog.
  await openDialog({ recordKeys, walkTo, keys }, page);
  if (keys.name === 'nvda') {
    const read = await inOtherMode(recordKeys, keys, async () => {
      await recordKeys(keys.top);
      return recordKeys(keys.sayAll, { quietFor: 2500 });
    });
    expect(read).not.toSay(BEHIND.map((text) => ({ words: text })));
  } else notAsserted(keys, 'reading the open dialog in browse mode');

  // Escape, from the field.
  await speech.record(() => nameField(page).focus());
  let escaped = await recordKeys(pageKeys.escape);
  // In a field, JAWS may take the first Escape to leave forms mode.
  if (keys.name === 'jaws' && (await dialog(page).isVisible())) {
    escaped = await recordKeys(pageKeys.escape);
  }
  await expect(dialog(page)).toBeHidden();
  expect(escaped).toSay({ words: 'Start a session' });
  await expect(start).toBeFocused();

  // Cancel, reached with Tab.
  await openDialog({ recordKeys, walkTo, keys }, page);
  await walkTo(pageKeys.tab, { words: 'Cancel' }, { max: 3 });
  const cancelled = await recordKeys(pageKeys.enter);
  await expect(dialog(page)).toBeHidden();
  expect(cancelled).toSay({ words: 'Start a session' });
  await expect(start).toBeFocused();

  expect((await listSessions(bridge)).sessions).toEqual([]);
});

test('Escape and Cancel close the end dialog, end nothing and return the focus', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  const session = await liveSessionWithEntry(bridge);
  await openAndListen(page, speech);
  await tabToButton({ recordKeys, walkTo, keys }, { words: 'End session' });
  const end = button(page, `End session #${session.id}`);

  await openDialog({ recordKeys, walkTo, keys }, page);
  const escaped = await recordKeys(pageKeys.escape);
  await expect(dialog(page)).toBeHidden();
  expect(escaped).toSay(numbered('End session', session.id));
  await expect(end).toBeFocused();

  // `Enter` right after the dialog opens: NVDA reads it through, which leaves its browse mode cursor
  // on the last button. That is Cancel, which has the focus.
  await openDialog({ recordKeys, walkTo, keys }, page);
  await expect(button(page, 'Cancel')).toBeFocused();
  const cancelled = await recordKeys(pageKeys.enter);
  await expect(dialog(page)).toBeHidden();
  expect(cancelled).toSay(numbered('End session', session.id));
  await expect(end).toBeFocused();

  expect((await listSessions(bridge)).currentId).toBe(session.id);
});
