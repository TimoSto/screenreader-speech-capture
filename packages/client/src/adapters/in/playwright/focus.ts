import type { FocusablePage, NativeInput } from '../../../application/ports/in/native-input.js';
import type { SpeechCapture } from '../../../application/ports/in/speech-capture.js';
import { SpeechTimeoutError } from '../../../domain/errors.js';
import {
  contentCornerPoint,
  parseWindowGeometry,
  READ_GEOMETRY_SCRIPT,
} from '../../../domain/native-input.js';

/** A Playwright `Page` as far as {@link focusPage} needs it. */
export interface ReloadablePage extends FocusablePage {
  reload(): Promise<unknown>;
  bringToFront(): Promise<void>;
}

/**
 * Gives the page's browser window OS-level focus (docs/usage/client.md#playwright-fixture): the
 * bridge brings it to the front if it started the browser (`bringToFront`), then
 * `page.bringToFront()` moves the browser's keyboard focus from its toolbar into the page.
 * Otherwise a native click on the top-left corner of the page content, then a reload, so the
 * click leaves no trace in it.
 */
export async function focusPage(
  input: Pick<NativeInput, 'click' | 'bringToFront'>,
  page: ReloadablePage,
) {
  if (await input.bringToFront(page)) {
    await page.bringToFront();
    return;
  }
  const geometry = parseWindowGeometry(await page.evaluate(READ_GEOMETRY_SCRIPT));
  await input.click(contentCornerPoint(geometry));
  await page.reload();
}

/**
 * The fixture's focus before a test: waits until the speech it causes pauses and moves the cursor
 * past it, so no wait of the test can match it. The test's transcript still has it. Speech that
 * never pauses is only a warning.
 */
export async function focusAndDrain(
  speech: Pick<SpeechCapture, 'record' | 'setCursor'>,
  focus: () => Promise<void>,
): Promise<void> {
  try {
    await speech.record(focus);
  } catch (error) {
    if (!(error instanceof SpeechTimeoutError)) throw error;
    const last = error.entries.at(-1);
    if (last !== undefined) speech.setCursor(last.seq);
    console.warn(
      `screenreader-speech-capture: speech went on after focusing the browser, so the test's ` +
        `first waits may match it. ${error.reason}`,
    );
  }
}
