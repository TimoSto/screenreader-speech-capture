import type { SpeechCapture } from '../../../application/ports/in/speech-capture.js';
import { BridgeHttpError, SpeechTruncatedError, TRUNCATED_HINT } from '../../../domain/errors.js';
import { sessionOwnership, type SessionOwnership } from '../../../domain/session-ownership.js';
import type { Session, SessionList } from '../../../domain/session.js';
import { isSpeech, type SpeechEntry } from '../../../domain/speech-entry.js';

/** When the fixture attaches the speech transcript of a test to the Playwright report. */
export type AttachMode = 'always' | 'on-failure' | 'off';

/** The parts of Playwright's `TestInfo` the session handling needs. */
export interface TestInfoLike {
  titlePath: string[];
  status?: string | undefined;
  expectedStatus: string;
  annotations: { type: string; description?: string }[];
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
 * There is one screen reader, so a session that replaced another client's, or that is no longer
 * current at the end, is reported in the test (an annotation and a warning). Only its own session
 * is ended.
 *
 * Only the start can fail the test. What comes after it reads a diagnostic and cleans up, so a
 * failure there is a warning: it must not fail a test that passed, nor hide why one failed.
 */
export async function withTestSession(
  speech: Pick<SpeechCapture, 'startSession' | 'getSpeech' | 'endSession' | 'sessions'>,
  testInfo: TestInfoLike,
  options: { run: string; attach: AttachMode },
  use: () => Promise<void>,
): Promise<void> {
  const session = await speech.startSession(sessionName(testInfo.titlePath), { run: options.run });
  if (session.replaced) {
    report(
      testInfo,
      'speech-session-replaced',
      `This test's session replaced ${describe(session.replaced)}. Two clients share one screen ` +
        'reader, or an earlier run left it open.',
    );
  }
  try {
    await use();
  } finally {
    const failed = testInfo.status !== undefined && testInfo.status !== testInfo.expectedStatus;
    const wantsTranscript =
      options.attach === 'always' || (options.attach === 'on-failure' && failed);
    const ownership = await ownershipOf(speech, session);
    // Read before ending: speech after the end belongs to no session.
    let transcript: string | undefined;
    if (wantsTranscript) {
      transcript =
        ownership.state === 'restarted' ? RESTARTED : await transcriptOf(speech, session);
    }
    let lost = whyLost(session, ownership);
    if (ownership.state === 'own') {
      const { end } = ownership;
      await attempt('end the speech session', async () => {
        if (!(await speech.endSession({ session: end }))) {
          lost ??= `Session ${end} stopped being current while the test ended.`;
        }
      });
    }
    if (lost !== undefined) report(testInfo, 'speech-session-lost', lost);
    if (transcript !== undefined) {
      await attempt('attach the speech transcript', () =>
        testInfo.attach('speech-transcript', { body: transcript, contentType: 'text/plain' }),
      );
    }
  }
}

const RESTARTED = '(speech transcript not available: the bridge restarted during the test)';

/** Whose session is current as the test ends. */
async function ownershipOf(
  speech: Pick<SpeechCapture, 'sessions'>,
  session: Session,
): Promise<SessionOwnership> {
  let list: SessionList;
  try {
    list = await speech.sessions();
  } catch (error) {
    warn('check whose session is current', error);
    // Ending by id is safe either way.
    return { state: 'own', end: session.id };
  }
  return sessionOwnership(session, list);
}

/** Why the test's session was no longer its own when the test ended, `undefined` if it was. */
function whyLost(session: Session, ownership: SessionOwnership): string | undefined {
  switch (ownership.state) {
    case 'own':
      return undefined;
    case 'restarted':
      return 'The bridge restarted during the test: its session and speech are gone.';
    case 'lost': {
      const { current } = ownership;
      const instead = current
        ? `${describe(current)} is current`
        : 'it was ended, or the bridge restarted';
      return (
        `Session ${session.id} was no longer current when the test ended: ${instead}. Speech ` +
        'since then is not in this transcript.'
      );
    }
  }
}

const describe = ({ id, name, client }: Session) =>
  `session ${id} "${name}" of ${client ?? 'an unknown client'}`;

/** Shows a problem with the session in the test's report and output. */
function report(testInfo: TestInfoLike, type: string, description: string): void {
  testInfo.annotations.push({ type, description });
  console.warn(`screenreader-speech-capture: ${description}`);
}

/**
 * The session's speech and markers (the bridge's for native input among them) as the attachment
 * shows them. Never rejects: if the speech can't be read, the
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
      entries = await speech.getSpeech({
        session: session.id,
        since: session.startSeq,
        includeMarkers: true,
      });
    } catch (error) {
      if (!(error instanceof SpeechTruncatedError)) throw error;
      entries = error.entries;
      note = `[incomplete: ${TRUNCATED_HINT}]\n`;
    }
    const lines = entries.map((e) => (isSpeech(e) ? e.text : `[marker] ${e.text}`));
    if (!entries.some(isSpeech)) lines.push('(no speech)');
    return `${note}${lines.join('\n')}`;
  } catch (error) {
    warn('read the speech transcript', error);
    // The bridge knows every id of its own run: one it doesn't know is from before a restart.
    if (error instanceof BridgeHttpError && error.kind === 'not-found') return RESTARTED;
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
