import type { SpeechCapture } from '../../../application/ports/in/speech-capture.js';
import { BridgeHttpError, SpeechTruncatedError, TRUNCATED_HINT } from '../../../domain/errors.js';
import type { Session, SessionList } from '../../../domain/session.js';
import type { SpeechEntry } from '../../../domain/speech-entry.js';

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
    const own = await ownership(speech, session);
    // Read before ending: speech after the end belongs to no session.
    let transcript: string | undefined;
    if (wantsTranscript) {
      transcript = own.restarted ? RESTARTED : await transcriptOf(speech, session);
    }
    let { lost } = own;
    const { end } = own;
    if (end !== undefined) {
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

interface Ownership {
  /** The session to end: the test's own, or one it started itself. */
  end?: number;
  /** Why the test's session was no longer the current one. */
  lost?: string;
  /** Its id now belongs to a session of a restarted bridge. */
  restarted?: boolean;
}

/** Whose session is current as the test ends. */
async function ownership(
  speech: Pick<SpeechCapture, 'sessions'>,
  session: Session,
): Promise<Ownership> {
  let list: SessionList;
  try {
    list = await speech.sessions();
  } catch (error) {
    warn('check whose session is current', error);
    // Ending by id is safe either way.
    return { end: session.id };
  }
  const current = list.sessions.find((s) => s.id === list.currentId);
  const own = list.sessions.find((s) => s.id === session.id);
  // Before API 1.29 ids start again after a restart; `startSeq` tells the two apart.
  if (own && own.startSeq !== session.startSeq) {
    return {
      restarted: true,
      lost: 'The bridge restarted during the test: its session and speech are gone.',
    };
  }
  if (current?.id === session.id) return { end: session.id };
  // The test started another session through the same client.
  if (current && session.client !== null && current.client === session.client) {
    return { end: current.id };
  }
  const instead = current
    ? `${describe(current)} is current`
    : 'it was ended, or the bridge restarted';
  return {
    lost:
      `Session ${session.id} was no longer current when the test ended: ${instead}. Speech since ` +
      'then is not in this transcript.',
  };
}

const describe = ({ id, name, client }: Session) =>
  `session ${id} "${name}" of ${client ?? 'an unknown client'}`;

/** Shows a problem with the session in the test's report and output. */
function report(testInfo: TestInfoLike, type: string, description: string): void {
  testInfo.annotations.push({ type, description });
  console.warn(`screenreader-speech-capture: ${description}`);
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
    // The bridge knows every id of its own run: one it doesn't know is from before a restart.
    if (error instanceof BridgeHttpError && error.status === 404) return RESTARTED;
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
