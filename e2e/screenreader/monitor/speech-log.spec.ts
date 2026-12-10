// Reading the speech log with the UI of another machine, which shows the log to the screen reader
// (docs/ROADMAP.md#m9-e2e-tests-, `monitor/speech-log.spec.ts`). The log's states a real bridge
// can't produce on demand (a session whose entries left, a dropped or refused stream) are the
// stub's.
import type { Page } from '@playwright/test';
import type { SessionDto } from '@screenreader-speech-capture/shared';
import type { BridgeProcess } from '../../support/bridge-process.js';
import { speak } from '../../support/voice.js';
import { addMarker, waitForSpeech } from '../../ui/api.js';
import { expect, openAndListen, stubbedTest, test } from '../harness/fixtures.js';
import { nvda } from '../harness/nvda.js';

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** `text` as words of its own, with any whitespace between them. */
const words = (text: string): RegExp =>
  new RegExp(
    `(?<![\\w-])${text.trim().split(/\s+/).map(escapeRegExp).join('\\s+')}(?![\\w-])`,
    'i',
  );

/** How often `text` is said in `said`, as words of its own. */
const times = (said: string, text: string) =>
  said.match(new RegExp(words(text).source, 'gi'))?.length ?? 0;

const SEQ_HELP =
  "Seq is the entry's number in the API (since, --since). It is large because it starts at the " +
  "bridge's start time; only its order matters. Numbers can be skipped.";

const logRegion = (page: Page) => page.getByRole('region', { name: 'Speech log' });

/** The bridge under test records each line, in order. */
async function sayLines(bridge: BridgeProcess, lines: readonly string[]) {
  for (const line of lines) {
    await speak(bridge.tcpPort, [line]);
    await waitForSpeech(bridge, line);
  }
}

/** The fixtures that press keys. */
interface Keys {
  readonly recordKeys: (
    keys: string,
    options?: { quietFor?: number; firstWithin?: number },
  ) => Promise<{ text: string }>;
  readonly walkKeys: (
    keys: string,
    options: { until: RegExp; max: number },
  ) => Promise<{ text: string }[]>;
}

/** The fixture's `speech`, as far as these tests record with it. */
interface SpeechRecorder {
  record(
    action: () => Promise<unknown>,
    options?: { firstWithin?: number; quietFor?: number },
  ): Promise<{ text: string }>;
}

/** To the "Speech log" landmark, then on with the arrow keys until `until`. */
async function readLogUntil({ recordKeys, walkKeys }: Keys, until: RegExp) {
  await recordKeys(nvda.top);
  await walkKeys(nvda.nextLandmark, { until: /\bSpeech log\b/i, max: 6 });
  return walkKeys(nvda.down, { until, max: 8 });
}

/**
 * Lets the bridge under test record a line every 700 ms, three times, and returns what the screen
 * reader says meanwhile, once the page shows the last line.
 */
async function linesArrive(
  page: Page,
  bridge: BridgeProcess,
  speech: SpeechRecorder,
  prefix: string,
) {
  const lines = [0, 1, 2].map((index) => `${prefix} ${index}`);
  const heard = await speech.record(
    async () => {
      for (const line of lines) {
        await speak(bridge.tcpPort, [line]);
        await page.waitForTimeout(700);
      }
      await expect(logRegion(page).getByText(lines.at(-1)!, { exact: true })).toBeVisible();
    },
    { firstWithin: 3000, quietFor: 1500 },
  );
  return heard.text;
}

test('the table says its name and the seq explanation; table keys read rows and columns by their headers', async ({
  page,
  speech,
  bridge,
  recordKeys,
  walkKeys,
}) => {
  await sayLines(bridge, ['first line', 'second line']);
  await openAndListen(page, speech);

  // The table key reaches the table by its name and description. NVDA reads the description
  // on, as lines of its own, before the first cell.
  await recordKeys(nvda.top);
  const table = await recordKeys(nvda.nextTable);
  expect(table.text).toMatch(/^.*\bSpeech\s+table\b/i);
  const head = await walkKeys(nvda.down, { until: /\bReceived\b/i, max: 4 });
  const description = [table, ...head].map((step) => step.text).join(' ');
  expect(description).toMatch(words(SEQ_HELP));

  // From the header row. A move to another column says its header, "Seq" once; a move to another
  // row says its number and the cell (NVDA, recorded on the VM).
  const row = await recordKeys(nvda.nextRow);
  expect(row.text).toMatch(/\b\d{2}:\d{2}:\d{2}\.\d{3}\b/);
  const text = await recordKeys(nvda.nextColumn);
  expect(text.text).toMatch(words('Spoken text'));
  expect(text.text).toMatch(words('first line'));
  const seq = await recordKeys(nvda.nextColumn);
  expect(times(seq.text, 'Seq'), seq.text).toBe(1);
  expect(seq.text).toMatch(/\d{5,}/);
  const next = await recordKeys(nvda.nextRow);
  expect(times(next.text, 'Seq'), next.text).toBeLessThanOrEqual(1);
  const back = await recordKeys(nvda.previousColumn);
  expect(back.text).toMatch(words('Spoken text'));
  expect(back.text).toMatch(words('second line'));
});

test('a marker row is read as "Marker:" and its label', async ({
  page,
  speech,
  bridge,
  recordKeys,
  walkKeys,
}) => {
  await sayLines(bridge, ['before the marker']);
  await addMarker(bridge, 'step 2');
  await openAndListen(page, speech);
  await readLogUntil({ recordKeys, walkKeys }, /\bReceived\b/i);

  await recordKeys(nvda.nextColumn);
  await recordKeys(nvda.nextRow);
  const marker = await recordKeys(nvda.nextRow);
  expect(marker.text).toMatch(words('Marker: step 2'));
});

test('new entries are not announced, with the reading position in the log or the focus on it, and the position stays', async ({
  page,
  speech,
  bridge,
  recordKeys,
  walkKeys,
}) => {
  await sayLines(bridge, ['first line', 'second line']);
  await openAndListen(page, speech);

  // The browse mode cursor on a row of the table.
  await readLogUntil({ recordKeys, walkKeys }, /\bReceived\b/i);
  await recordKeys(nvda.nextColumn);
  const before = await recordKeys(nvda.nextRow);
  expect(before.text).toMatch(words('first line'));
  expect(await linesArrive(page, bridge, speech, 'a line while reading')).toBe('');
  const line = await recordKeys('Insert+Up');
  expect(line.text, 'the line read before').toMatch(words('first line'));

  // The focus on the log, as after Tab.
  await speech.record(() => logRegion(page).focus());
  expect(await linesArrive(page, bridge, speech, 'a line while focused')).toBe('');
  await expect(logRegion(page)).toBeFocused();
});

test('the log is reached with Tab and scrolled with the keyboard; Jump to latest is found and leaves the focus on the log', async ({
  page,
  speech,
  bridge,
  recordKeys,
  walkKeys,
}) => {
  const lines = Array.from({ length: 60 }, (_, index) => `line ${index + 1}`);
  await speak(bridge.tcpPort, lines);
  await waitForSpeech(bridge, 'line 60');
  await openAndListen(page, speech);
  const scroller = logRegion(page);
  // e2e has no DOM types: the element as far as it is read.
  const scrollTop = () => scroller.evaluate((element: { scrollTop: number }) => element.scrollTop);

  await recordKeys(nvda.top);
  await walkKeys(nvda.tab, { until: /\bSpeech log\b/i, max: 12 });
  await expect(scroller).toBeFocused();
  // At its end: the log follows the newest row.
  await expect(logRegion(page).getByText('line 60', { exact: true })).toBeInViewport();
  const bottom = await scrollTop();
  expect(bottom).toBeGreaterThan(0);

  // The page's keys scroll it in focus mode, which the region doesn't switch to by itself.
  await recordKeys(nvda.toggleMode);
  try {
    await recordKeys('PageUp');
    await recordKeys('PageUp');
    expect(await scrollTop()).toBeLessThan(bottom);
    const jump = page.getByRole('button', { name: 'Jump to latest' });
    await expect(jump).toBeVisible();

    const found = await recordKeys(nvda.tab);
    expect(found.text).toMatch(words('Jump to latest'));
    await expect(jump).toBeFocused();
    const jumped = await recordKeys(nvda.enter, { quietFor: 1500 });
    await expect(jump).toBeHidden();
    expect(jumped.text).toMatch(words('Speech log'));
    await expect(scroller).toBeFocused();
    await expect.poll(scrollTop).toBeGreaterThanOrEqual(bottom);
  } finally {
    await recordKeys(nvda.toggleMode);
  }
});

test('"No speech yet" is read in an empty log', async ({ page, speech, recordKeys, walkKeys }) => {
  await openAndListen(page, speech);
  const read = await readLogUntil({ recordKeys, walkKeys }, /\bNo speech yet\b/i);
  const after = await recordKeys(nvda.down);
  expect([...read, after].map((step) => step.text).join(' ')).toMatch(
    words('Make the screen reader speak.'),
  );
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
  async ({ page, speech, stub, recordKeys, walkKeys }) => {
    // The list still has the session, the buffer none of its entries.
    stub.sessions = { sessions: [ENDED], currentId: null, outsideEntries: 0 };
    await openAndListen(page, speech, `./?session=${ENDED.id}`);
    const read = await readLogUntil({ recordKeys, walkKeys }, /\bNo entries left\b/i);
    const after = await recordKeys(nvda.down);
    expect([...read, after].map((step) => step.text).join(' ')).toMatch(
      words("This session's entries are no longer in the buffer."),
    );
  },
);

const LOST = 'Connection lost, reconnecting';
const FAILED = 'The speech could not be loaded.';
const REFUSAL = 'The bridge is shutting down';

stubbedTest(
  'a dropped stream is announced, and a reconnect that is refused',
  async ({ page, speech, stub }) => {
    stub.say('before');
    await openAndListen(page, speech, './');

    const dropped = await speech.record(
      async () => {
        stub.dropStreams();
        await expect(page.getByRole('status').filter({ hasText: LOST })).toBeVisible();
      },
      { firstWithin: 3000, quietFor: 1500 },
    );
    expect(dropped.text).toMatch(words(LOST));

    // The browser tries again after a few seconds, and gives up on the refusal.
    stub.refuse('GET /speech/stream', 'SERVICE_UNAVAILABLE', REFUSAL);
    const refused = await speech.record(
      async () => {
        stub.resumeStreams();
        await expect(page.getByRole('alert').filter({ hasText: FAILED })).toBeVisible({
          timeout: 15_000,
        });
      },
      { firstWithin: 3000, quietFor: 1500 },
    );
    expect(refused.text).toMatch(words(FAILED));
  },
);

stubbedTest('a stream refused on the first load is announced', async ({ page, speech, stub }) => {
  stub.refuse('GET /speech/stream', 'SERVICE_UNAVAILABLE', REFUSAL);
  const loaded = await openAndListen(page, speech, './');
  await expect(page.getByRole('alert').filter({ hasText: FAILED })).toBeVisible();
  expect(loaded.text).toMatch(words(FAILED));
});
