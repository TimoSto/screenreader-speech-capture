// An experiment, not a regression test: does reading a log that isn't hidden from the screen reader
// ever end, when what it says is recorded into that same log (#1028)? It decides whether a warning
// is enough on the bridge's own machine (docs/implementation/decisions.md, "A UI opened on the
// bridge's machine hides its log from the screen reader"). A failure that says "still reading" is a
// result: the loop is real. Off unless E2E_EXPOSED_LOG=1, as a loop fills the VM's buffer until the
// test stops it (e2e/README.md#screen-reader).
import type { Page } from '@playwright/test';
import type { ScreenReader } from '@screenreader-speech-capture/client/playwright';
import { exposedLogEnabled } from '../harness/environment.js';
import { expect, exposedTest, open, PAGE_LOAD } from '../harness/fixtures.js';
import { logRegion, logRows, readLogUntil } from '../harness/monitor.js';

/** A row that is in the log before the page opens: heard, it proves that the log was read. */
const PROBE = 'probe before reading';

type Entries = Awaited<ReturnType<ScreenReader['speech']['getSpeech']>>;

/** The speech a `SpeechTimeoutError` holds; any other error is thrown on. */
function entriesOfTimeout(error: unknown): Entries {
  if (error instanceof Error && error.name === 'SpeechTimeoutError' && 'entries' in error) {
    return error.entries as Entries;
  }
  throw error;
}

/** Runs `start`, and expects that the reading it causes reaches the log and ends by itself. */
async function expectReadingEnds(
  page: Page,
  speech: ScreenReader['speech'],
  start: () => Promise<unknown>,
): Promise<void> {
  let ended = true;
  let entries: Entries;
  try {
    ({ entries } = await speech.record(start, PAGE_LOAD));
  } catch (error) {
    entries = entriesOfTimeout(error);
    ended = false;
  }
  const said = entries.map((entry) => entry.text);
  const summary = `${said.length} utterances, ${await logRows(page).count()} rows in the log`;
  exposedTest.info().annotations.push({ type: 'reading', description: summary });

  // First: a reading that never came to the log says nothing about a loop.
  expect(said.join(' '), 'the log was read').toMatch(new RegExp(PROBE, 'i'));
  expect(
    ended,
    `still reading after ${PAGE_LOAD.timeout / 1000} s: ${summary}. The last:\n${said.slice(-10).join('\n')}`,
  ).toBe(true);
}

exposedTest.skip(!exposedLogEnabled(), 'an experiment that can loop: set E2E_EXPOSED_LOG=1');
exposedTest.setTimeout(180_000);

exposedTest.beforeEach(async ({ screenReader: { speech } }) => {
  await speech.mark(PROBE);
});

// Also when the test failed: without the page there is nothing left to read.
exposedTest.afterEach(async ({ page, screenReader: { pressKeys, keys } }) => {
  try {
    await page.goto('about:blank');
  } finally {
    await pressKeys(keys.stopSpeech, { expectedTarget: 'any' });
  }
});

/** Opens the Monitor and stops the reading that starts by itself, which may not end. */
async function openInSilence(
  page: Page,
  { speech, pressKeys, keys }: Pick<ScreenReader, 'speech' | 'pressKeys' | 'keys'>,
): Promise<void> {
  await open(page);
  await expect(logRegion(page)).toBeVisible();
  await speech.waitForOutput(/Monitor/i, { timeout: 15_000 });
  await pressKeys(keys.stopSpeech);
  await speech.waitForSilence({ quietFor: PAGE_LOAD.quietFor, timeout: 30_000 });
}

exposedTest('the reading after loading ends', async ({ page, screenReader: { speech, keys } }) => {
  exposedTest.skip(keys.name === 'jaws', 'JAWS does not read the page by itself after loading');
  await expectReadingEnds(page, speech, () => open(page));
});

exposedTest('say all from the top ends', async ({ page, screenReader }) => {
  const { speech, recordKeys, pressKeys, keys } = screenReader;
  await openInSilence(page, screenReader);
  await recordKeys(keys.top);
  await expectReadingEnds(page, speech, () => pressKeys(keys.sayAll));
});

// "A row is only read when I move to it": each move ends, and without one nothing is said, although
// what the moves said has become new rows below.
exposedTest('moving row by row ends at each row, then silence', async ({ page, screenReader }) => {
  const { speech, recordKeys, walkKeys, walkTo, keys } = screenReader;
  await openInSilence(page, screenReader);
  await readLogUntil({ recordKeys, walkTo, keys }, { words: 'Received' });

  // `walkKeys` rejects when a press stays silent or its speech doesn't end.
  const steps = await walkKeys(keys.nextRow, { max: 5 });
  exposedTest.info().annotations.push({
    type: 'utterances per row',
    description: steps.map((step) => step.entries.length).join(', '),
  });

  const idle = await speech.record(() => page.waitForTimeout(5000), {
    firstWithin: 6000,
    quietFor: 1500,
  });
  expect(idle.text).toBe('');
});
