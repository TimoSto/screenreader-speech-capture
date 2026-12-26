// Reading the speech log with the UI of another machine, which shows the log to the screen reader
// (docs/ROADMAP.md#m9-e2e-tests-, `monitor/speech-log.spec.ts`). The log's states a real bridge
// can't produce on demand (a session whose entries left, a dropped or refused stream) are the
// stub's.
import type { SessionDto } from '@screenreader-speech-capture/shared';
import { speak } from '../../support/voice.js';
import { addMarker, waitForSpeech } from '../../ui/api.js';
import {
  ANNOUNCEMENT,
  expect,
  openAndListen,
  stubbedTest,
  test,
  openAndRead,
} from '../harness/fixtures.js';
import { inOtherMode, notAsserted } from '../harness/keys.js';
import { linesArrive, logRegion, readLogUntil, sayLines } from '../harness/monitor.js';
import { pageKeys } from '../harness/page-keys.js';
import { spoken } from '../harness/patterns.js';

const SEQ_HELP =
  "Seq is the entry's number in the API (since, --since). It is large because it starts at the " +
  "bridge's start time; only its order matters. Numbers can be skipped.";

// The table says its name and the seq explanation; table keys read rows and columns by their
// headers.
test('the log table and its headers', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkKeys, keys },
}) => {
  await sayLines(bridge, ['first line', 'second line']);
  await openAndListen(page, speech);

  // The table key reaches the table by its name: NVDA says "Speech table", JAWS "table with 3
  // columns and 3 rows" around it, so only the name is asserted (the role is the key's).
  await recordKeys(keys.top);
  const table = await recordKeys(keys.nextTable);
  expect(table).toSay(keys.name === 'nvda' ? /^.*\bSpeech\s+table\b/i : { words: 'Speech' });
  // The description (`aria-describedby`) comes before the first cell: NVDA reads on to both, as lines
  // of their own; JAWS says both with the table key, which lands on that cell.
  const head =
    keys.name === 'nvda'
      ? await walkKeys(pageKeys.down, { until: { words: 'Received' }, max: 4 })
      : [];
  expect([table, ...head]).toSay([spoken(SEQ_HELP), { words: 'Received' }]);

  // From the header row. A move to another column says its header, "Seq" once; a move to another
  // row says its number and the cell (NVDA, recorded on the VM).
  const row = await recordKeys(keys.nextRow);
  expect(row).toSay(/\b\d{2}:\d{2}:\d{2}\.\d{3}\b/);
  const text = await recordKeys(keys.nextColumn);
  expect(text).toSay([{ words: 'Spoken text' }, { words: 'first line' }]);
  const seq = await recordKeys(keys.nextColumn);
  expect(seq).toSay({ words: 'Seq' }, { times: 1 });
  // JAWS may read it digit by digit.
  expect(seq).toSay(/(?:\d\s*){5,}/);
  const next = await recordKeys(keys.nextRow);
  // At most once: not twice in a row.
  expect(next).not.toSayInOrder([{ words: 'Seq' }, { words: 'Seq' }]);
  const back = await recordKeys(keys.previousColumn);
  expect(back).toSay([{ words: 'Spoken text' }, { words: 'second line' }]);
});

test('a marker row is read as "Marker:" and its label', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await sayLines(bridge, ['before the marker']);
  await addMarker(bridge, 'step 2');
  await openAndListen(page, speech);
  await readLogUntil({ recordKeys, walkTo, keys }, { words: 'Received' });

  await recordKeys(keys.nextColumn);
  await recordKeys(keys.nextRow);
  const marker = await recordKeys(keys.nextRow);
  expect(marker).toSay({ words: 'Marker: step 2' });
});

test('an error marker row is read as "Error marker:" and its label', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await sayLines(bridge, ['before the marker']);
  await addMarker(bridge, 'Test failed: boom', 'error');
  await openAndListen(page, speech);
  await readLogUntil({ recordKeys, walkTo, keys }, { words: 'Received' });

  await recordKeys(keys.nextColumn);
  await recordKeys(keys.nextRow);
  const marker = await recordKeys(keys.nextRow);
  expect(marker).toSay({ words: 'Error marker: Test failed: boom' });
});

// New entries are not announced, with the reading position in the log or the focus on it, and the
// position stays.
test('new log entries are not announced', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await sayLines(bridge, ['first line', 'second line']);
  await openAndListen(page, speech);

  // The browse mode cursor on a row of the table.
  await readLogUntil({ recordKeys, walkTo, keys }, { words: 'Received' });
  await recordKeys(keys.nextColumn);
  const before = await recordKeys(keys.nextRow);
  expect(before).toSay({ words: 'first line' });
  expect(
    await linesArrive(page, bridge, speech, 'a line while reading', {
      count: 3,
      within: logRegion(page),
    }),
  ).toBe('');
  const line = await recordKeys('Insert+Up');
  expect(line, 'the line read before').toSay({ words: 'first line' });

  // The focus on the log, as after Tab.
  await speech.record(() => logRegion(page).focus());
  expect(
    await linesArrive(page, bridge, speech, 'a line while focused', {
      count: 3,
      within: logRegion(page),
    }),
  ).toBe('');
  await expect(logRegion(page)).toBeFocused();
});

// The log is reached with Tab and scrolled with the keyboard; Jump to latest is found and leaves
// the focus on the log.
test('scrolling the log and Jump to latest', async ({
  page,
  bridge,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  const lines = Array.from({ length: 60 }, (_, index) => `line ${index + 1}`);
  await speak(bridge.tcpPort, lines);
  await waitForSpeech(bridge, 'line 60');
  await openAndListen(page, speech);
  const scroller = logRegion(page);
  // e2e has no DOM types: the element as far as it is read.
  const scrollTop = () => scroller.evaluate((element: { scrollTop: number }) => element.scrollTop);

  await recordKeys(keys.top);
  await walkTo(pageKeys.tab, { words: 'Speech log' });
  await expect(scroller).toBeFocused();
  // NVDA's reading on load scrolls the log, and where it leaves it varies: start from the end.
  await scroller.evaluate((element: { scrollTop: number; scrollHeight: number }) => {
    element.scrollTop = element.scrollHeight;
  });
  // At its end: the log follows the newest row.
  await expect(logRegion(page).getByText('line 60', { exact: true })).toBeInViewport();
  const bottom = await scrollTop();
  expect(bottom).toBeGreaterThan(0);

  const jumps = async () => {
    expect(await scrollTop()).toBeLessThan(bottom);
    const jump = page.getByRole('button', { name: 'Jump to latest' });
    await expect(jump).toBeVisible();

    const found = await recordKeys(pageKeys.tab);
    expect(found).toSay({ words: 'Jump to latest' });
    await expect(jump).toBeFocused();
    const jumped = await recordKeys(pageKeys.enter);
    await expect(jump).toBeHidden();
    expect(jumped).toSay({ words: 'Speech log' });
    await expect(scroller).toBeFocused();
    await expect.poll(scrollTop).toBeGreaterThanOrEqual(bottom);
  };
  if (keys.name === 'nvda') {
    // The page's keys scroll it in focus mode, which the region doesn't switch to by itself.
    await inOtherMode(recordKeys, keys, async () => {
      await recordKeys('PageUp');
      await recordKeys('PageUp');
      await jumps();
    });
  } else {
    // JAWS has no key for that mode: scrolled by a script.
    notAsserted(keys, 'scrolling the log with the keyboard');
    await scroller.evaluate((element: { scrollTop: number }) => {
      element.scrollTop = 0;
    });
    await jumps();
  }
});

test('"No speech yet" is read in an empty log', async ({
  page,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  await openAndListen(page, speech);
  const read = await readLogUntil({ recordKeys, walkTo, keys }, { words: 'No speech yet' });
  const after = await recordKeys(pageKeys.down);
  expect([...read, after]).toSay({ words: 'Make the screen reader speak.' });
});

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
  '"No entries left" is read for a session whose entries left the buffer',
  async ({ page, stub, screenReader: { speech, recordKeys, walkTo, keys } }) => {
    // The list still has the session, the buffer none of its entries.
    stub.sessions = { sessions: [ENDED], currentId: null, outsideEntries: 0 };
    await openAndListen(page, speech, `./?session=${ENDED.id}`);
    const read = await readLogUntil({ recordKeys, walkTo, keys }, { words: 'No entries left' });
    const after = await recordKeys(pageKeys.down);
    expect([...read, after]).toSay({
      words: "This session's entries are no longer in the buffer.",
    });
  },
);

const LOST = 'Connection lost, reconnecting';
const FAILED = 'The speech could not be loaded.';
const REFUSAL = 'The bridge is shutting down';

stubbedTest(
  'a dropped stream is announced, and a reconnect that is refused',
  async ({ page, stub, screenReader: { speech } }) => {
    stub.say('before');
    await openAndListen(page, speech, './');

    const dropped = await speech.record(async () => {
      stub.dropStreams();
      await expect(page.getByRole('status').filter({ hasText: LOST })).toBeVisible();
    }, ANNOUNCEMENT);
    expect(dropped).toSay({ words: LOST });

    // The browser tries again after a few seconds, and gives up on the refusal.
    stub.refuse('GET /speech/stream', 'SERVICE_UNAVAILABLE', REFUSAL);
    const refused = await speech.record(async () => {
      stub.resumeStreams();
      await expect(page.getByRole('alert').filter({ hasText: FAILED })).toBeVisible({
        timeout: 15_000,
      });
    }, ANNOUNCEMENT);
    expect(refused).toSay({ words: FAILED });
  },
);

stubbedTest(
  'a stream refused on the first load is announced',
  async ({ page, stub, screenReader: { speech, recordKeys, keys } }) => {
    stub.refuse('GET /speech/stream', 'SERVICE_UNAVAILABLE', REFUSAL);
    // Say all, not the reading after loading: JAWS doesn't read the page by itself.
    const loaded = await openAndRead(page, speech, recordKeys, keys, './');
    await expect(page.getByRole('alert').filter({ hasText: FAILED })).toBeVisible();
    expect(loaded).toSay({ words: FAILED });
  },
);
