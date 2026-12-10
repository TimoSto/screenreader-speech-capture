// Starting and ending a session from the sessions pane (docs/ROADMAP.md#m9-e2e-tests-,
// `monitor/sessions-actions.spec.ts`). The sessions are the bridge under test's; only a refusal
// needs the stub.
import type { Page } from '@playwright/test';
import type { BridgeProcess } from '../../support/bridge-process.js';
import { speak } from '../../support/voice.js';
import { listSessions, startSession, waitForSpeech } from '../../ui/api.js';
import { expect, openAndListen, stubbedTest, test } from '../harness/fixtures.js';
import { nvda } from '../harness/nvda.js';

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** `text` as words of its own, with any whitespace between them. */
const words = (text: string): RegExp =>
  new RegExp(
    `(?<![\\w-])${text.trim().split(/\s+/).map(escapeRegExp).join('\\s+')}(?![\\w-])`,
    'i',
  );

// NVDA says "#" as "number", recorded on the VM: "End session #7" is "End session  number 7".
const numbered = (text: string, id: number): RegExp =>
  new RegExp(`${words(text).source}\\s+(?:#|number\\s+)${id}\\b`, 'i');

const RUN_HELP = 'Groups sessions, for example one run id per test run.';
const END_CONSEQUENCE = 'Speech captured after this belongs to no session.';
const DROP_CONSEQUENCE =
  'This session has no entries, so ending it deletes it. Its number is not reused.';

/** The texts of the page behind a dialog, which reading the dialog must not reach. */
const BEHIND = ['Session to show', 'Records outside sessions', 'Speech log', 'Log actions'];

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', typeof name === 'string' ? { name, exact: true } : { name });
const nameField = (page: Page) => page.getByRole('textbox', { name: 'Name' });
const runField = (page: Page) => page.getByRole('textbox', { name: 'Run (optional)' });
const dialog = (page: Page) => page.getByRole('dialog');

/** The fixtures that press keys. */
interface Keys {
  readonly recordKeys: (keys: string, options?: { quietFor?: number }) => Promise<{ text: string }>;
  readonly walkKeys: (
    keys: string,
    options: { until: RegExp; max: number },
  ) => Promise<{ text: string }[]>;
}

/**
 * To the pane's start or end button the way a screen reader user gets there: the "Sessions"
 * landmark, then `Tab` past the buttons before it. Returns what the last `Tab` said.
 */
async function tabToButton({ recordKeys, walkKeys }: Keys, name: RegExp): Promise<string> {
  await recordKeys(nvda.top);
  await walkKeys(nvda.nextLandmark, { until: /^Sessions\b/i, max: 4 });
  const tabs = await walkKeys(nvda.tab, { until: name, max: 4 });
  return tabs.at(-1)!.text;
}

/** Opens the dialog of the focused button with `Enter`, and returns what that says. */
async function openDialog({ recordKeys }: Keys, page: Page): Promise<string> {
  const opened = await recordKeys(nvda.enter, { quietFor: 1500 });
  await expect(dialog(page)).toBeVisible();
  return opened.text;
}

/** A live session with one entry, the bridge under test's current one. */
async function liveSessionWithEntry(bridge: BridgeProcess) {
  const session = await startSession(bridge, 'checkout test');
  await speak(bridge.tcpPort, ['a line of the checkout test']);
  await waitForSpeech(bridge, 'a line of the checkout test');
  return session;
}

test('Start a session opens a dialog that says its title and focuses the name; both fields are read with their help', async ({
  page,
  speech,
  recordKeys,
  walkKeys,
}) => {
  await openAndListen(page, speech);
  await tabToButton({ recordKeys, walkKeys }, /\bStart a session\b/i);

  const opened = await openDialog({ recordKeys, walkKeys }, page);
  expect(opened).toMatch(words('Start a session'));
  expect(opened).toMatch(words('Name'));
  await expect(nameField(page)).toBeFocused();
  // Required is a state; NVDA's word for it is its own, so it is checked in the page.
  await expect(nameField(page)).toBeEditable();
  await expect(nameField(page)).toHaveAttribute('required');

  const run = await recordKeys(nvda.tab);
  expect(run.text).toMatch(words('Run (optional)'));
  expect(run.text).toMatch(words(RUN_HELP));
  await expect(runField(page)).toBeFocused();

  // Back on the name, which has no help: nothing is read for it but its name and state.
  const name = await recordKeys(nvda.shiftTab);
  expect(name.text).toMatch(words('Name'));
  expect(name.text).not.toMatch(words(RUN_HELP));
  expect(name.text).not.toMatch(/\d+\s*(?:\/|slash)\s*\d+/i);
});

test('an empty name is heard, and no session starts', async ({
  page,
  speech,
  bridge,
  recordKeys,
  walkKeys,
}) => {
  await openAndListen(page, speech);
  await tabToButton({ recordKeys, walkKeys }, /\bStart a session\b/i);
  await openDialog({ recordKeys, walkKeys }, page);

  // Enter in the empty field confirms the dialog, which refuses it.
  const refused = await recordKeys(nvda.enter, { quietFor: 1500 });
  expect(refused.text).toMatch(words('Enter a name.'));
  await expect(nameField(page)).toBeFocused();
  await expect(dialog(page)).toBeVisible();
  expect((await listSessions(bridge)).sessions).toEqual([]);
});

stubbedTest(
  'a refusal of the bridge is heard, and the dialog keeps the name',
  async ({ page, speech, stub, recordKeys, walkKeys }) => {
    const message = 'The bridge is shutting down';
    stub.refuse('POST /sessions', 'SERVICE_UNAVAILABLE', message);
    await openAndListen(page, speech, './');
    await tabToButton({ recordKeys, walkKeys }, /\bStart a session\b/i);
    await openDialog({ recordKeys, walkKeys }, page);
    // Typing isn't what is tested: filled through the browser, then confirmed with Enter.
    await speech.record(() => nameField(page).fill('checkout test'));

    const refused = await recordKeys(nvda.enter, { quietFor: 1500 });
    expect(refused.text).toMatch(words(message));
    await expect(dialog(page)).toBeVisible();
    await expect(nameField(page)).toHaveValue('checkout test');
  },
);

test('after the start the focus is on End session with its number, and the session is in the list', async ({
  page,
  speech,
  bridge,
  recordKeys,
  walkKeys,
}) => {
  await openAndListen(page, speech);
  await tabToButton({ recordKeys, walkKeys }, /\bStart a session\b/i);
  await openDialog({ recordKeys, walkKeys }, page);
  await speech.record(() => nameField(page).fill('checkout test'));
  await recordKeys(nvda.tab);
  await speech.record(() => runField(page).fill('nightly-42'));

  const started = await recordKeys(nvda.enter, { quietFor: 1500 });
  await expect(dialog(page)).toBeHidden();
  const list = await listSessions(bridge);
  const session = list.sessions.find((candidate) => candidate.id === list.currentId)!;
  expect(session).toMatchObject({ name: 'checkout test', run: 'nightly-42' });

  expect(started.text).toMatch(numbered('End session', session.id));
  await expect(button(page, `End session #${session.id}`)).toBeFocused();
  await expect(
    page
      .getByRole('listbox', { name: 'Session to show' })
      .getByRole('option', { name: /^checkout test, live, run nightly-42\b/ }),
  ).toBeVisible();
});

test('ending asks with title and consequence; afterwards the focus is on Start a session', async ({
  page,
  speech,
  bridge,
  recordKeys,
  walkKeys,
}) => {
  const session = await liveSessionWithEntry(bridge);
  await openAndListen(page, speech);
  await tabToButton({ recordKeys, walkKeys }, /\bEnd session\b/i);

  const asked = await openDialog({ recordKeys, walkKeys }, page);
  expect(asked).toMatch(numbered('End session', session.id));
  expect(asked).toMatch(words(END_CONSEQUENCE));

  // From Cancel, which has the focus first, to the confirm button.
  await walkKeys(nvda.tab, { until: /^\s*End session\b/i, max: 2 });
  const ended = await recordKeys(nvda.enter, { quietFor: 1500 });
  expect(ended.text).toMatch(words('Start a session'));
  await expect(button(page, 'Start a session')).toBeFocused();
  expect((await listSessions(bridge)).currentId).toBeNull();
});

test('ending a session without entries asks to drop it; afterwards the focus is on Start a session', async ({
  page,
  speech,
  bridge,
  recordKeys,
  walkKeys,
}) => {
  const session = await startSession(bridge, 'empty test');
  await openAndListen(page, speech);
  await tabToButton({ recordKeys, walkKeys }, /\bEnd session\b/i);

  const asked = await openDialog({ recordKeys, walkKeys }, page);
  expect(asked).toMatch(numbered('Drop session', session.id));
  expect(asked).toMatch(words(DROP_CONSEQUENCE));

  await walkKeys(nvda.tab, { until: /^\s*End session\b/i, max: 2 });
  const ended = await recordKeys(nvda.enter, { quietFor: 1500 });
  expect(ended.text).toMatch(words('Start a session'));
  await expect(button(page, 'Start a session')).toBeFocused();
  expect((await listSessions(bridge)).sessions).toEqual([]);
});

test('Escape and Cancel close the start dialog, start nothing and return the focus; the page behind it is not read', async ({
  page,
  speech,
  bridge,
  recordKeys,
  walkKeys,
}) => {
  await openAndListen(page, speech);
  await tabToButton({ recordKeys, walkKeys }, /\bStart a session\b/i);
  const start = button(page, 'Start a session');

  // Reading the open dialog from its top in browse mode stays in it.
  await openDialog({ recordKeys, walkKeys }, page);
  await recordKeys(nvda.toggleMode);
  let read;
  try {
    await recordKeys(nvda.top);
    read = await recordKeys(nvda.sayAll, { quietFor: 2500 });
  } finally {
    await recordKeys(nvda.toggleMode);
  }
  for (const text of BEHIND) expect(read.text, text).not.toMatch(words(text));

  // Escape, from the field.
  await speech.record(() => nameField(page).focus());
  const escaped = await recordKeys(nvda.escape, { quietFor: 1500 });
  await expect(dialog(page)).toBeHidden();
  expect(escaped.text).toMatch(words('Start a session'));
  await expect(start).toBeFocused();

  // Cancel, reached with Tab.
  await openDialog({ recordKeys, walkKeys }, page);
  await walkKeys(nvda.tab, { until: /\bCancel\b/i, max: 3 });
  const cancelled = await recordKeys(nvda.enter, { quietFor: 1500 });
  await expect(dialog(page)).toBeHidden();
  expect(cancelled.text).toMatch(words('Start a session'));
  await expect(start).toBeFocused();

  expect((await listSessions(bridge)).sessions).toEqual([]);
});

test('Escape and Cancel close the end dialog, end nothing and return the focus', async ({
  page,
  speech,
  bridge,
  recordKeys,
  walkKeys,
}) => {
  const session = await liveSessionWithEntry(bridge);
  await openAndListen(page, speech);
  await tabToButton({ recordKeys, walkKeys }, /\bEnd session\b/i);
  const end = button(page, `End session #${session.id}`);

  await openDialog({ recordKeys, walkKeys }, page);
  const escaped = await recordKeys(nvda.escape, { quietFor: 1500 });
  await expect(dialog(page)).toBeHidden();
  expect(escaped.text).toMatch(numbered('End session', session.id));
  await expect(end).toBeFocused();

  // Cancel has the focus when the dialog opens, but NVDA's browse mode cursor has read on to the
  // confirm button (#708): Cancel is reached by moving the focus, which the cursor follows.
  await openDialog({ recordKeys, walkKeys }, page);
  await expect(button(page, 'Cancel')).toBeFocused();
  await recordKeys(nvda.tab);
  const back = await recordKeys(nvda.shiftTab);
  expect(back.text).toMatch(words('Cancel'));
  await expect(button(page, 'Cancel')).toBeFocused();
  const cancelled = await recordKeys(nvda.enter, { quietFor: 1500 });
  await expect(dialog(page)).toBeHidden();
  expect(cancelled.text).toMatch(numbered('End session', session.id));
  await expect(end).toBeFocused();

  expect((await listSessions(bridge)).currentId).toBe(session.id);
});

// NVDA reads an opened dialog through, which leaves its browse mode cursor on the last button, the
// confirm button, while the focus is on Cancel; Enter then confirms
// (https://github.com/TimoSto/screenreader-speech-capture/issues/708). Expected to fail until that
// is fixed: then this test fails, and loses its `test.fail`.
test('Enter right after the end dialog opens activates Cancel, the focused button', async ({
  page,
  speech,
  bridge,
  recordKeys,
  walkKeys,
}) => {
  test.fail();
  const session = await liveSessionWithEntry(bridge);
  await openAndListen(page, speech);
  await tabToButton({ recordKeys, walkKeys }, /\bEnd session\b/i);
  await openDialog({ recordKeys, walkKeys }, page);
  await expect(button(page, 'Cancel')).toBeFocused();

  await recordKeys(nvda.enter, { quietFor: 1500 });
  await expect(dialog(page)).toBeHidden();
  expect((await listSessions(bridge)).currentId).toBe(session.id);
});
