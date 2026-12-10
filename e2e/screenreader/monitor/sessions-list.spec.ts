// Choosing a session: the list "Session to show" (docs/ROADMAP.md#m9-e2e-tests-,
// `monitor/sessions-list.spec.ts`). Which options it holds is read from the bridge under test, not
// written here, so the test holds for whatever sessions it finds.
import type { SessionListDto } from '@screenreader-speech-capture/shared';
import { speak } from '../../support/voice.js';
import { endSession, listSessions, startSession, waitForSpeech } from '../../ui/api.js';
import { expect, openAndListen, test } from '../harness/fixtures.js';
import { nvda } from '../harness/nvda.js';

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

test('the list is reached with Tab after the landmark key, and the arrows read every option', async ({
  page,
  speech,
  bridge,
  recordKeys,
  walkKeys,
  expectWalk,
}) => {
  // Ended sessions stay in the list only while they have entries, so each one says a line. One line
  // before them gives the speech outside any session.
  const say = async (line: string) => {
    await speak(bridge.tcpPort, [line]);
    await waitForSpeech(bridge, line);
  };
  await say('a line outside sessions');
  await startSession(bridge, 'checkout test', { run: 'nightly-42' });
  await say('a line of the checkout test');
  await endSession(bridge);
  await startSession(bridge, 'login test');
  await say('a line of the login test');
  await endSession(bridge);
  await startSession(bridge, 'search test');
  await say('a line of the search test');

  await openAndListen(page, speech);
  const list = await listSessions(bridge);
  const options = expectedOptions(list);
  const count = options.length;
  const start = selectedIndex(list);
  const items = page.getByRole('listbox', { name: 'Session to show' }).getByRole('option');
  await expect(items, 'the options the bridge has').toHaveCount(count);

  // The way a screen reader user gets there: to the "Sessions" landmark, then Tab. The buttons of
  // the pane's header come first; which of them can be focused depends on the data, so they are
  // passed without asserting them.
  await recordKeys(nvda.top);
  await walkKeys(nvda.nextLandmark, { until: /^Sessions\b/i, max: 4 });
  const tabs = await walkKeys(nvda.tab, { until: /Session to show/i, max: 5 });

  // One tab stop, on the selected option, which says the list's name and its own.
  const arrived = tabs.at(-1)!.text;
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
