// Choosing a session: the list "Session to show" (docs/ROADMAP.md#m9-e2e-tests-,
// `monitor/sessions-list.spec.ts`). Which options it holds is read from the bridge under test, not
// written here, so the test holds for whatever sessions it finds.
import type { SayPattern } from '@screenreader-speech-capture/client/playwright';
import type { SessionListDto } from '@screenreader-speech-capture/shared';
import type { BridgeProcess } from '../../support/bridge-process.js';
import { addMarker, endSession, listSessions, startSession } from '../../ui/api.js';
import { expect, openAndListen, test } from '../harness/fixtures.js';
import { inOtherMode, leaveFormsMode, tabIn, type Keys } from '../harness/keys.js';
import { linesArrive, sayLine, sessionsList } from '../harness/monitor.js';
import { STATE } from '../harness/page-structure.js';
import { numbered, spoken } from '../harness/patterns.js';
import { pageKeys } from '../harness/page-keys.js';
import { expectChosen } from '../harness/chosen.js';

/** An option of the list as the screen reader has to say it. */
interface ExpectedOption {
  /** For the walk's labels. */
  readonly name: string;
  /** What its speech has to hold, the position aside. */
  readonly say: readonly SayPattern[];
}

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
        spoken(session.name),
        ...(session.id === list.currentId ? [{ words: 'live' }] : []),
        // A session with an error marker (a failed test) says so, not only by its icon.
        ...((session.errorMarkers ?? 0) > 0 ? [{ words: 'failed' }] : []),
        ...(session.run === null ? [] : [spoken(`run ${session.run}`)]),
        spoken(`Session ${session.id}`),
      ],
    })),
    { name: 'Records outside sessions', say: [{ words: 'Records outside sessions' }] },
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

/**
 * Three sessions and speech outside them: "checkout test" (run "nightly-42") and "login test" ended,
 * "search test" live. Ended sessions stay in the list only while they have entries, so each one
 * says a line. "login test" failed: it holds an error marker.
 */
async function fillBridge(bridge: BridgeProcess) {
  await sayLine(bridge, 'a line outside sessions');
  await startSession(bridge, 'checkout test', { run: 'nightly-42' });
  await sayLine(bridge, 'a line of the checkout test');
  await endSession(bridge);
  await startSession(bridge, 'login test');
  await sayLine(bridge, 'a line of the login test');
  await addMarker(bridge, 'Test failed: boom', 'error');
  await endSession(bridge);
  await startSession(bridge, 'search test');
  await sayLine(bridge, 'a line of the search test');
}

/**
 * The way a screen reader user gets to the list: to the "Sessions" landmark, then `Tab`. The buttons
 * of the pane's header come first; which of them can be focused depends on the data, so they are
 * passed without asserting them. Returns what the last `Tab` said.
 */
function tabToList(keys: Keys) {
  return tabIn(keys, /^Sessions\b/, /Session to show/);
}

test('the list is reached with Tab after the landmark key, and the arrows read every option', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, expectWalk, keys },
}) => {
  await fillBridge(bridge);
  await openAndListen(page, speech);
  const list = await listSessions(bridge);
  const options = expectedOptions(list);
  const count = options.length;
  const start = selectedIndex(list);
  const items = sessionsList(page).getByRole('option');
  await expect(items, 'the options the bridge has').toHaveCount(count);

  // One tab stop, on the selected option, which says the list's name and its own.
  const arrived = await tabToList({ recordKeys, walkTo, keys });
  expect(arrived).toSay({ words: 'Session to show' });
  expect(arrived, `the selected option, "${options[start]!.name}"`).toSay([
    ...options[start]!.say,
    position(start, count),
  ]);
  await expect(items.nth(start)).toBeFocused();
  await expect(items.nth(start)).toHaveAttribute('aria-selected', 'true');

  // Down from the selected option passes every other one and wraps back to it: an option too many
  // or too few puts the walk out of step. The arrows move the focus, not the selection. What the
  // screen reader says about it ("not selected" from NVDA on the others) is in state words of its
  // own and of its language (e2e/README.md#rules), so the state it reads is checked in the page.
  await expectWalk(
    pageKeys.down,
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
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await openAndListen(page, speech);
  const options = sessionsList(page).getByRole('option');
  await expect(options).toHaveCount(1);

  // Reading on from the landmark, the text comes after the pane's buttons.
  await recordKeys(keys.top);
  await walkTo(keys.nextLandmark, /^Sessions\b/, { max: 4 });
  await walkTo(pageKeys.down, /No sessions in the buffer\.\s+Start one with the play button\./);

  // The list still holds the speech outside sessions, which is selected.
  const arrived = await tabToList({ recordKeys, walkTo, keys });
  expect(arrived).toSay([{ words: 'Records outside sessions' }, position(0, 1)]);
  await expect(options).toBeFocused();
  await expect(options).toHaveAttribute('aria-selected', 'true');

  // Chosen with Enter, it is named in the address and stays selected and focused.
  await recordKeys(pageKeys.enter);
  await expect(page).toHaveURL(/\?session=none$/);
  await expect(options).toBeFocused();
  await expect(options).toHaveAttribute('aria-selected', 'true');
});

test('the list is one tab stop: Tab and Shift+Tab from an option leave it', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, expectWalk, keys },
}) => {
  await fillBridge(bridge);
  await openAndListen(page, speech);
  await tabToList({ recordKeys, walkTo, keys });
  const selected = sessionsList(page).getByRole('option', { selected: true });
  await expect(selected).toBeFocused();

  // Forward past the other options to the log's first control; back to the selected option, and on
  // to the button before the list.
  const list = { words: 'Session to show' };
  await expectWalk(pageKeys.tab, [
    {
      sayNot: list,
      label: 'forward out of the list',
      check: () => expect(page.getByRole('button', { name: 'Add marker' })).toBeFocused(),
    },
    {
      key: pageKeys.shiftTab,
      say: list,
      label: 'back to the selected option',
      check: () => expect(selected).toBeFocused(),
    },
    {
      key: pageKeys.shiftTab,
      say: { words: 'End session' },
      sayNot: list,
      label: 'back out of the list',
      check: () => expect(page.getByRole('button', { name: /^End session #\d+$/ })).toBeFocused(),
    },
  ]);
});

test('in browse mode the list reads its selected option', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await fillBridge(bridge);
  await openAndListen(page, speech);
  const list = await listSessions(bridge);
  const options = expectedOptions(list);
  const start = selectedIndex(list);

  // Reading on from the landmark with the arrow keys: the list is one line, its selected option.
  // JAWS says the list's name on a line of its own before it.
  await recordKeys(keys.top);
  await walkTo(keys.nextLandmark, /^Sessions\b/, { max: 4 });
  const name = await walkTo(pageKeys.down, /Session to show/);
  const line = keys.name === 'jaws' ? await recordKeys(pageKeys.down) : name;
  expect(line, options[start]!.name).toSay(options[start]!.say);
  const others = options.filter((_, index) => index !== start);
  expect(line).not.toSay(others.map((other) => spoken(other.name)));
});

test('Enter and Space select an option: it is said, the focus stays, and the log has its heading', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await fillBridge(bridge);
  await openAndListen(page, speech);
  const list = await listSessions(bridge);
  const options = expectedOptions(list);
  const items = sessionsList(page).getByRole('option');
  await tabToList({ recordKeys, walkTo, keys });

  // `Tab` into the list switches NVDA to focus mode, so the arrows reach the page. They only move
  // the focus (the first test), so each key moves on and then selects. The first navigation of a
  // page also announces its title again (SvelteKit's announcer), which isn't asserted.
  const start = selectedIndex(list);
  for (const [step, key] of [pageKeys.enter, pageKeys.space].entries()) {
    const index = start + 1 + step;
    await recordKeys(pageKeys.down);
    const chosen = await recordKeys(key);
    expectChosen(chosen, keys, `${key} on "${options[index]!.name}"`);
    await expect(items.nth(index)).toBeFocused();
    await expect(items.nth(index)).toHaveAttribute('aria-selected', 'true');
  }

  // The heading of the log names the session last chosen, found with the heading key in browse
  // mode: the next heading after the list. NVDA says "#" as "number".
  const session = list.sessions[start + 2]!;
  const nextHeading = () => recordKeys(keys.nextHeading);
  let heading;
  if (keys.name === 'nvda') heading = await inOtherMode(recordKeys, keys, nextHeading);
  else {
    await leaveFormsMode({ recordKeys, keys });
    heading = await nextHeading();
  }
  expect(heading).toSay(numbered(session.name, session.id));
  await expect(
    page.getByRole('heading', { level: 2, name: `${session.name} #${session.id}` }),
  ).toBeVisible();
});

// The live session's option and, while no session runs, "Records outside sessions" leave out what
// grows with each entry: with it in their names, the screen reader would read the focused option
// again for each entry, and in front of the recording bridge each reading adds entries.
test('with the focus on the live session the screen reader falls silent as entries arrive', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await fillBridge(bridge);
  await openAndListen(page, speech);
  const list = await listSessions(bridge);
  const arrived = await tabToList({ recordKeys, walkTo, keys });
  expect(arrived).toSay({ words: 'search test' });
  await expect(sessionsList(page).getByRole('option').nth(selectedIndex(list))).toBeFocused();

  expect(await linesArrive(page, bridge, speech, 'a line of the live session', { count: 4 })).toBe(
    '',
  );
});

test('with the focus on "Records outside sessions" and no session running, it falls silent too', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await sayLine(bridge, 'a line outside sessions');
  await openAndListen(page, speech);
  const arrived = await tabToList({ recordKeys, walkTo, keys });
  expect(arrived).toSay({ words: 'Records outside sessions' });

  expect(await linesArrive(page, bridge, speech, 'another line outside', { count: 4 })).toBe('');
});

test('a session another client starts or ends moves no focus and says nothing', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await fillBridge(bridge);
  await openAndListen(page, speech);
  await tabToList({ recordKeys, walkTo, keys });
  // An ended session's option: one that stays in the list, whatever starts or ends.
  await recordKeys(pageKeys.down);
  const focused = sessionsList(page).getByRole('option', { name: /^login test\b/ });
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
  await expect(sessionsList(page).getByRole('option', { name: /^another client\b/ })).toBeVisible();
  await expect(focused).toBeFocused();
});

// The collapse button says whether the pane is expanded, keeps the focus, and hides the options.
test('the collapse button of the sessions pane', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkKeys, walkTo, keys },
}) => {
  await fillBridge(bridge);
  await openAndListen(page, speech);
  await tabToList({ recordKeys, walkTo, keys });

  // Back from the list past the header's buttons to the first. Its states are NVDA's words.
  const back = await walkTo(pageKeys.shiftTab, /Collapse sessions/, { max: 4 });
  expect(back).toSay(STATE.expanded);
  const collapse = page.getByRole('button', { name: 'Collapse sessions' });
  await expect(collapse).toBeFocused();

  // Collapsed: the button keeps the focus under its new name, and Tab passes no option.
  const collapsed = await recordKeys(pageKeys.enter);
  expect(collapsed).toSay([{ words: 'Expand sessions' }, STATE.collapsed]);
  const expand = page.getByRole('button', { name: 'Expand sessions' });
  await expect(expand).toBeFocused();
  await expect(sessionsList(page)).toHaveCount(0);
  const tabs = await walkKeys(pageKeys.tab, { until: { words: 'Add marker' }, max: 3 });
  expect(tabs).not.toSay({ words: 'Session to show' });

  // Expanded again with Space, from the button.
  await speech.record(() => expand.focus());
  const expanded = await recordKeys(pageKeys.space);
  expect(expanded).toSay([{ words: 'Collapse sessions' }, STATE.expanded]);
  await expect(collapse).toBeFocused();
  await expect(sessionsList(page).getByRole('option')).toHaveCount(4);
});
