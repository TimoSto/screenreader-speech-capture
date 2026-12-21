// What the tests that walk a real page with screen reader keys share.
import type { Page } from '@playwright/test';
import type {
  NativeInputFixtures,
  RecordDefaults,
  ScreenReaderKeys,
  SpeechCapture,
} from '@screenreader-speech-capture/client/playwright';

/** The times of a step that loads a page, such as `Enter` on a link: it is read with pauses. */
export const PAGE_LOAD = {
  firstWithin: 5000,
  quietFor: 3000,
  timeout: 45_000,
} satisfies RecordDefaults;

/** The times of a step after which the screen reader announces a change by itself. */
export const ANNOUNCEMENT = { firstWithin: 3000, quietFor: 1500 } satisfies RecordDefaults;

/**
 * The screen reader's own words for states and languages. Recorded with NVDA, English speech;
 * another screen reader or language needs its own.
 */
export const STATE = {
  expanded: { words: 'expanded' },
  collapsed: { words: 'collapsed' },
  /** Said where the page marks a part as French. */
  french: { words: 'French' },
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
