import type { SpeechCapture } from '../../../application/ports/in/speech-capture.js';
import { SpeechTruncatedError, TRUNCATED_HINT } from '../../../domain/errors.js';
import type { Session } from '../../../domain/session.js';
import type { SpeechEntry } from '../../../domain/speech-entry.js';

/** When the fixture attaches the speech transcript of a test to the Playwright report. */
export type AttachMode = 'always' | 'on-failure' | 'off';

/** The parts of Playwright's `TestInfo` the session handling needs. */
export interface TestInfoLike {
  titlePath: string[];
  status?: string | undefined;
  expectedStatus: string;
  attach(name: string, options: { body: string; contentType: string }): Promise<void>;
}

/** Name of a test's session: its title path without the project/file prefix. */
export function sessionName(titlePath: readonly string[]): string {
  // Playwright's titlePath starts with the file name (and project); keep file and titles.
  return titlePath.filter((part) => part !== '').join(' › ');
}

/**
 * One session per test (docs/usage/client.md#playwright-fixture): starts it, runs the test body
 * (`use`), ends it and attaches the transcript. The buffer is not cleared.
 *
 * Only the start can fail the test. What comes after it reads a diagnostic and cleans up, so a
 * failure there is a warning: it must not fail a test that passed, nor hide why one failed.
 */
export async function withTestSession(
  speech: Pick<SpeechCapture, 'startSession' | 'getSpeech' | 'endSession'>,
  testInfo: TestInfoLike,
  options: { run: string; attach: AttachMode },
  use: () => Promise<void>,
): Promise<void> {
  const session = await speech.startSession(sessionName(testInfo.titlePath), { run: options.run });
  try {
    await use();
  } finally {
    const failed = testInfo.status !== undefined && testInfo.status !== testInfo.expectedStatus;
    const wantsTranscript =
      options.attach === 'always' || (options.attach === 'on-failure' && failed);
    // Read before ending: speech after the end belongs to no session.
    const transcript = wantsTranscript ? await transcriptOf(speech, session) : undefined;
    await attempt('end the speech session', () => speech.endSession());
    if (transcript !== undefined) {
      await attempt('attach the speech transcript', () =>
        testInfo.attach('speech-transcript', { body: transcript, contentType: 'text/plain' }),
      );
    }
  }
}

/**
 * The session's speech as the attachment shows it. Never rejects: if the speech can't be read, the
 * text says why.
 */
async function transcriptOf(
  speech: Pick<SpeechCapture, 'getSpeech'>,
  session: Session,
): Promise<string> {
  try {
    let entries: SpeechEntry[];
    // Ahead of the speech: what is missing is its start.
    let note = '';
    try {
      entries = await speech.getSpeech({ session: session.id, since: session.startSeq });
    } catch (error) {
      if (!(error instanceof SpeechTruncatedError)) throw error;
      entries = error.entries;
      note = `[incomplete: ${TRUNCATED_HINT}]\n`;
    }
    return `${note}${entries.map((e) => e.text).join('\n') || '(no speech)'}`;
  } catch (error) {
    warn('read the speech transcript', error);
    return `(speech transcript not available: ${messageOf(error)})`;
  }
}

/** Runs a step of the teardown; a failure is only warned about. */
async function attempt(what: string, step: () => Promise<unknown>): Promise<void> {
  try {
    await step();
  } catch (error) {
    warn(what, error);
  }
}

function warn(what: string, error: unknown): void {
  console.warn(`screenreader-speech-capture: could not ${what}: ${messageOf(error)}`);
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
