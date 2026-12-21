// What the screen reader tests share. `test` drives a browser on the VM and records the screen reader.
import type { Page } from '@playwright/test';
import type {
  NativeInputFixtures,
  RecordDefaults,
  ScreenReaderKeys,
  SpeechCapture,
} from '@screenreader-speech-capture/client/playwright';

export { expect, test } from '@screenreader-speech-capture/client/playwright';

/** The times of a step that loads a page, such as `Enter` on a link: it is read with pauses. */
export const PAGE_LOAD = {
  firstWithin: 5000,
  quietFor: 3000,
  timeout: 45_000,
} satisfies RecordDefaults;

/** The times of a `speech.record` around a change the screen reader announces by itself. */
export const ANNOUNCEMENT = { firstWithin: 3000, quietFor: 1500 } satisfies RecordDefaults;

/** States in the screen reader's words. Recorded with NVDA, English; another language needs its own. */
export const STATE = {
  unavailable: { words: 'unavailable' },
} as const;

type Opening = Pick<NativeInputFixtures, 'recordKeys'> & {
  page: Page;
  speech: Pick<SpeechCapture, 'mark' | 'waitForOutput'>;
  keys: ScreenReaderKeys;
};

/**
 * Opens a page, waits until the screen reader has said its `title`, and goes to the top. It stops the
 * reading there: reading a long page to its end takes longer than a test should.
 */
export async function openPage(
  { page, speech, recordKeys, keys }: Opening,
  url: string,
  title: RegExp,
) {
  const { seq } = await speech.mark('open the page');
  await page.goto(url);
  await speech.waitForOutput(title, { since: seq, timeout: 15_000 });
  // The long pause takes in a late line of the reading.
  await recordKeys(keys.stopSpeech, { firstWithin: 3000, quietFor: 3000 });
  await recordKeys(keys.top);
}
