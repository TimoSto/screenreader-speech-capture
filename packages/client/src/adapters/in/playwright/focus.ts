import type { SpeechCapture } from '../../../application/ports/in/speech-capture.js';
import { SpeechTimeoutError } from '../../../domain/errors.js';

/**
 * The fixture's focus before a test: waits until the speech it causes pauses and moves the cursor
 * past it, so no wait of the test can match it. The test's transcript still has it. Speech that
 * never pauses is only a warning.
 */
export async function focusAndDrain(
  speech: Pick<SpeechCapture, 'record' | 'setCursor'>,
  focus: () => Promise<void>,
  warn: (message: string) => void,
): Promise<void> {
  try {
    await speech.record(focus);
  } catch (error) {
    if (!(error instanceof SpeechTimeoutError)) throw error;
    const last = error.entries.at(-1);
    if (last !== undefined) speech.setCursor(last.seq);
    warn(
      `screenreader-speech-capture: speech went on after focusing the browser, so the test's ` +
        `first waits may match it. ${error.reason}`,
    );
  }
}
