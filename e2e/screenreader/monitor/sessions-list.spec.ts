// Choosing a session: the list "Session to show" (docs/ROADMAP.md#m9-e2e-tests-,
// `monitor/sessions-list.spec.ts`). Which options it holds is read from the bridge under test, not
// written here, so the test holds for whatever sessions it finds.
import type { Page } from '@playwright/test';
import type { SessionListDto } from '@screenreader-speech-capture/shared';
import type { BridgeProcess } from '../../support/bridge-process.js';
import { speak } from '../../support/voice.js';
import { endSession, listSessions, startSession, waitForSpeech } from '../../ui/api.js';
import { expect, openAndListen, test } from '../harness/fixtures.js';
import { nvda } from '../harness/nvda.js';
import { STATE } from '../harness/page-structure.js';

/** An option of the list as the screen reader has to say it. */
interface ExpectedOption {
  /** For the walk's labels. */
  readonly name: string;
  /** What its speech has to hold, the position aside. */
  readonly say: readonly RegExp[];
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** `text` as a whole: "Session 1" doesn't match "Session 12". */
const word = (text: string): RegExp => new RegExp(`\\b${escapeRegExp(text)}\\b`, 'i');

/**
 * The options in the list's order: the sessions newest first, as `GET /sessions` gives them, then
 * the pinned "Records outside sessions". Only their names are asserted, not the duration or the
 * number of entries, which a live session leaves out (`describeSession` in packages/ui).
 */
function expectedOptions(list: SessionListDto): ExpectedOption[] {
  return [
    ...list.sessions.map((session) => ({
      name: session.name,
      say: [
        word(session.name),
        ...(session.id === list.currentId ? [word('live')] : []),
        ...(session.run === null ? [] : [word(`run ${session.run}`)]),
        word(`Session ${session.id}`),
      ],
    })),
    { name: 'Records outside sessions', say: [word('Records outside sessions')] },
  ];
}

/**
 * The option a page without `?session=` selects: the current session, else the speech outside
 * (`selectedScope` in packages/ui/src/lib/core/sessions.ts).
 */
function selectedIndex(list: SessionListDto): number {
  const current = list.sessions.findIndex((session) => session.id === list.currentId);
  return current === -1 ? list.sessions.length : current;
}

// NVDA says an option's position in the list, "2 of 4" (default settings, recorded on the VM).
const position = (index: number, count: number): RegExp =>
  new RegExp(`\\b${index + 1} of ${count}\\b`);

// NVDA's word for an option's selection, recorded on the VM: "selected" when an option becomes the
// selected one, "not selected" on the others.
const SELECTED = /(?<!\bnot )\bselected\b/i;

/** The bridge under test speaks `line`, and has recorded it. */
async function say(bridge: BridgeProcess, line: string) {
  await speak(bridge.tcpPort, [line]);
  await waitForSpeech(bridge, line);
}

/**
 * Three sessions and speech outside them: "checkout test" (run "nightly-42") and "login test" ended,
 * "search test" live. Ended sessions stay in the list only while they have entries, so each one
 * says a line.
 */
async function fillBridge(bridge: BridgeProcess) {
  await say(bridge, 'a line outside sessions');
  await startSession(bridge, 'checkout test', { run: 'nightly-42' });
  await say(bridge, 'a line of the checkout test');
  await endSession(bridge);
  await startSession(bridge, 'login test');
  await say(bridge, 'a line of the login test');
  await endSession(bridge);
  await startSession(bridge, 'search test');
  await say(bridge, 'a line of the search test');
}

const listbox = (page: Page) => page.getByRole('listbox', { name: 'Session to show' });

/** The fixtures a test of the list needs to reach it. */
interface Keys {
  readonly recordKeys: (keys: string) => Promise<{ text: string }>;
  readonly walkKeys: (
    keys: string,
    options: { until: RegExp; max: number },
  ) => Promise<{ text: string }[]>;
}

/**
 * The way a screen reader user gets to the list: to the "Sessions" landmark, then `Tab`. The buttons
 * of the pane's header come first; which of them can be focused depends on the data, so they are
 * passed without asserting them. Returns what the last `Tab` said.
 */
async function tabToList({ recordKeys, walkKeys }: Keys): Promise<string> {
  await recordKeys(nvda.top);
  await walkKeys(nvda.nextLandmark, { until: /^Sessions\b/i, max: 4 });
  const tabs = await walkKeys(nvda.tab, { until: /Session to show/i, max: 5 });
  return tabs.at(-1)!.text;
}

/**
 * Lets the bridge under test record a line every 700 ms, four times, and returns what the screen
 * reader says meanwhile, once the page shows the last line. 700 ms is longer than a line takes to
 * reach the page, so each line is a change of the page on its own.
 */
async function linesArrive(
  page: Page,
  bridge: BridgeProcess,
  speech: SpeechRecorder,
  prefix: string,
) {
  const lines = [0, 1, 2, 3].map((index) => `${prefix} ${index}`);
  const heard = await speech.record(
    async () => {
      for (const line of lines) {
        await speak(bridge.tcpPort, [line]);
        await page.waitForTimeout(700);
      }
      await expect(page.getByText(lines.at(-1)!, { exact: true })).toBeVisible();
    },
    { firstWithin: 3000, quietFor: 1500 },
  );
  return heard.text;
}

/** The fixture's `speech`, as far as these tests record with it. */
interface SpeechRecorder {
  record(
    action: () => Promise<void>,
    options?: { firstWithin?: number; quietFor?: number },
  ): Promise<{ text: string }>;
}

test('the list is reached with Tab after the landmark key, and the arrows read every option', async ({
  page,
  speech,
  bridge,
  recordKeys,
  walkKeys,
  expectWalk,
}) => {
  await fillBridge(bridge);
  await openAndListen(page, speech);
  const list = await listSessions(bridge);
  const options = expectedOptions(list);
  const count = options.length;
  const start = selectedIndex(list);
  const items = listbox(page).getByRole('option');
  await expect(items, 'the options the bridge has').toHaveCount(count);

  // One tab stop, on the selected option, which says the list's name and its own.
  const arrived = await tabToList({ recordKeys, walkKeys });
  expect(arrived).toMatch(/Session to show/i);
  for (const pattern of [...options[start]!.say, position(start, count)]) {
    expect(arrived, `the selected option, "${options[start]!.name}"`).toMatch(pattern);
  }
  await expect(items.nth(start)).toBeFocused();
  await expect(items.nth(start)).toHaveAttribute('aria-selected', 'true');

  // Down from the selected option passes every other one and wraps back to it: an option too many
  // or too few puts the walk out of step. The arrows move the focus, not the selection. What the
  // screen reader says about it ("not selected" from NVDA on the others) is in state words of its
  // own and of its language (e2e/README.md#rules), so the state it reads is checked in the page.
  await expectWalk(
    nvda.down,
    options.map((_, step) => {
      const index = (start + 1 + step) % count;
      const option = options[index]!;
      return {
        say: [...option.say, position(index, count)],
        label: `down to "${option.name}"`,
        check: async () => {
          await expect(items.nth(index)).toBeFocused();
          await expect(items.nth(index)).toHaveAttribute('aria-selected', String(index === start));
        },
      };
    }),
  );
});

test('without sessions, the empty text is read and "Records outside sessions" can be chosen', async ({
  page,
  speech,
  recordKeys,
  walkKeys,
}) => {
  await openAndListen(page, speech);
  const options = listbox(page).getByRole('option');
  await expect(options).toHaveCount(1);

  // Reading on from the landmark, the text comes after the pane's buttons.
  await recordKeys(nvda.top);
  await walkKeys(nvda.nextLandmark, { until: /^Sessions\b/i, max: 4 });
  await walkKeys(nvda.down, {
    until: /No sessions in the buffer\.\s+Start one with the play button\./i,
    max: 5,
  });

  // The list still holds the speech outside sessions, which is selected.
  const arrived = await tabToList({ recordKeys, walkKeys });
  expect(arrived).toMatch(word('Records outside sessions'));
  expect(arrived).toMatch(position(0, 1));
  await expect(options).toBeFocused();
  await expect(options).toHaveAttribute('aria-selected', 'true');

  // Chosen with Enter, it is named in the address and stays selected and focused.
  await recordKeys(nvda.enter);
  await expect(page).toHaveURL(/\?session=none$/);
  await expect(options).toBeFocused();
  await expect(options).toHaveAttribute('aria-selected', 'true');
});

test('the list is one tab stop: Tab and Shift+Tab from an option leave it', async ({
  page,
  speech,
  bridge,
  recordKeys,
  walkKeys,
}) => {
  await fillBridge(bridge);
  await openAndListen(page, speech);
  await tabToList({ recordKeys, walkKeys });
  const selected = listbox(page).getByRole('option', { selected: true });
  await expect(selected).toBeFocused();

  // Forward: past the other options, to the log's first control.
  const forward = await recordKeys(nvda.tab);
  expect(forward.text).not.toMatch(/Session to show/i);
  await expect(page.getByRole('button', { name: 'Add marker' })).toBeFocused();

  // Back to the selected option, and on to the button before the list.
  const back = await recordKeys(nvda.shiftTab);
  expect(back.text).toMatch(/Session to show/i);
  await expect(selected).toBeFocused();
  const before = await recordKeys(nvda.shiftTab);
  expect(before.text).toMatch(/\bEnd session\b/i);
  expect(before.text).not.toMatch(/Session to show/i);
  await expect(page.getByRole('button', { name: /^End session #\d+$/ })).toBeFocused();
});

test('in browse mode the list reads its selected option', async ({
  page,
  speech,
  bridge,
  recordKeys,
  walkKeys,
}) => {
  await fillBridge(bridge);
  await openAndListen(page, speech);
  const list = await listSessions(bridge);
  const options = expectedOptions(list);
  const start = selectedIndex(list);

  // Reading on from the landmark with the arrow keys: the list is one line, its selected option.
  await recordKeys(nvda.top);
  await walkKeys(nvda.nextLandmark, { until: /^Sessions\b/i, max: 4 });
  const lines = await walkKeys(nvda.down, { until: /Session to show/i, max: 6 });
  const line = lines.at(-1)!.text;
  for (const pattern of options[start]!.say) expect(line, options[start]!.name).toMatch(pattern);
  for (const other of options.filter((_, index) => index !== start)) {
    expect(line, `not "${other.name}"`).not.toMatch(word(other.name));
  }
});

test('Enter and Space select an option: it is said, the focus stays, and the log has its heading', async ({
  page,
  speech,
  bridge,
  recordKeys,
  walkKeys,
}) => {
  await fillBridge(bridge);
  await openAndListen(page, speech);
  const list = await listSessions(bridge);
  const options = expectedOptions(list);
  const items = listbox(page).getByRole('option');
  await tabToList({ recordKeys, walkKeys });

  // `Tab` into the list switches NVDA to focus mode, so the arrows reach the page. They only move
  // the focus (the first test), so each key moves on and then selects. The first navigation of a
  // page also announces its title again (SvelteKit's announcer), which isn't asserted.
  const start = selectedIndex(list);
  for (const [step, key] of [nvda.enter, nvda.space].entries()) {
    const index = start + 1 + step;
    await recordKeys(nvda.down);
    const chosen = await recordKeys(key);
    expect(chosen.text, `${key} on "${options[index]!.name}"`).toMatch(SELECTED);
    await expect(items.nth(index)).toBeFocused();
    await expect(items.nth(index)).toHaveAttribute('aria-selected', 'true');
  }

  // The heading of the log names the session last chosen, found with the heading key in browse
  // mode: the next heading after the list. NVDA says "#" as "number".
  const session = list.sessions[start + 2]!;
  await recordKeys(nvda.toggleMode);
  let heading;
  try {
    heading = await recordKeys(nvda.nextHeading);
  } finally {
    await recordKeys(nvda.toggleMode);
  }
  expect(heading.text).toMatch(word(session.name));
  expect(heading.text).toMatch(word(String(session.id)));
  await expect(
    page.getByRole('heading', { level: 2, name: `${session.name} #${session.id}` }),
  ).toBeVisible();
});

// The live session's option and, while no session runs, "Records outside sessions" leave out what
// grows with each entry: with it in their names, the screen reader would read the focused option
// again for each entry, and in front of the recording bridge each reading adds entries.
test('with the focus on the live session the screen reader falls silent as entries arrive', async ({
  page,
  speech,
  bridge,
  recordKeys,
  walkKeys,
}) => {
  await fillBridge(bridge);
  await openAndListen(page, speech);
  const list = await listSessions(bridge);
  const arrived = await tabToList({ recordKeys, walkKeys });
  expect(arrived).toMatch(word('search test'));
  await expect(listbox(page).getByRole('option').nth(selectedIndex(list))).toBeFocused();

  expect(await linesArrive(page, bridge, speech, 'a line of the live session')).toBe('');
});

test('with the focus on "Records outside sessions" and no session running, it falls silent too', async ({
  page,
  speech,
  bridge,
  recordKeys,
  walkKeys,
}) => {
  await say(bridge, 'a line outside sessions');
  await openAndListen(page, speech);
  const arrived = await tabToList({ recordKeys, walkKeys });
  expect(arrived).toMatch(word('Records outside sessions'));

  expect(await linesArrive(page, bridge, speech, 'another line outside')).toBe('');
});

test('a session another client starts or ends moves no focus and says nothing', async ({
  page,
  speech,
  bridge,
  recordKeys,
  walkKeys,
}) => {
  await fillBridge(bridge);
  await openAndListen(page, speech);
  await tabToList({ recordKeys, walkKeys });
  // An ended session's option: one that stays in the list, whatever starts or ends.
  await recordKeys(nvda.down);
  const focused = listbox(page).getByRole('option', { name: /^login test\b/ });
  await expect(focused).toBeFocused();

  const ended = await speech.record(() => endSession(bridge), { firstWithin: 3000 });
  expect(ended.text, 'the live session ends').toBe('');
  await expect(page.getByRole('button', { name: 'Start a session' })).toBeVisible();
  await expect(focused).toBeFocused();

  const started = await speech.record(
    async () => {
      await startSession(bridge, 'another client');
    },
    { firstWithin: 3000 },
  );
  expect(started.text, 'another session starts').toBe('');
  await expect(listbox(page).getByRole('option', { name: /^another client\b/ })).toBeVisible();
  await expect(focused).toBeFocused();
});

test('the collapse button says whether the pane is expanded, keeps the focus, and hides the options', async ({
  page,
  speech,
  bridge,
  recordKeys,
  walkKeys,
}) => {
  await fillBridge(bridge);
  await openAndListen(page, speech);
  await tabToList({ recordKeys, walkKeys });

  // Back from the list past the header's buttons to the first. Its states are NVDA's words.
  const back = await walkKeys(nvda.shiftTab, { until: /Collapse sessions/i, max: 4 });
  expect(back.at(-1)!.text).toMatch(STATE.expanded);
  const collapse = page.getByRole('button', { name: 'Collapse sessions' });
  await expect(collapse).toBeFocused();

  // Collapsed: the button keeps the focus under its new name, and Tab passes no option.
  const collapsed = await recordKeys(nvda.enter);
  expect(collapsed.text).toMatch(/\bExpand sessions\b/i);
  expect(collapsed.text).toMatch(STATE.collapsed);
  const expand = page.getByRole('button', { name: 'Expand sessions' });
  await expect(expand).toBeFocused();
  await expect(listbox(page)).toHaveCount(0);
  const tabs = await walkKeys(nvda.tab, { until: /\bAdd marker\b/i, max: 3 });
  for (const tab of tabs) expect(tab.text).not.toMatch(/Session to show/i);

  // Expanded again with Space, from the button.
  await speech.record(() => expand.focus());
  const expanded = await recordKeys(nvda.space);
  expect(expanded.text).toMatch(/\bCollapse sessions\b/i);
  expect(expanded.text).toMatch(STATE.expanded);
  await expect(collapse).toBeFocused();
  await expect(listbox(page).getByRole('option')).toHaveCount(4);
});
