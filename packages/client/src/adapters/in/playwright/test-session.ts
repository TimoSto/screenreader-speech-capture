import { stripVTControlCharacters } from 'node:util';
import { API_LIMITS, errorMessage } from '@screenreader-speech-capture/shared/rules';
import type { SpeechCapture } from '../../../application/ports/in/speech-capture.js';
import { BridgeHttpError, SpeechTruncatedError, TRUNCATED_HINT } from '../../../domain/errors.js';
import { sessionOwnership, type SessionOwnership } from '../../../domain/session-ownership.js';
import type { Session, SessionList } from '../../../domain/session.js';
import { isSpeech, taggedText, type SpeechEntry } from '../../../domain/speech-entry.js';

/** When the fixture attaches the speech transcript of a test to the Playwright report. */
export type AttachMode = 'always' | 'on-failure' | 'off';

/** The parts of Playwright's `TestInfo` the session handling needs. */
export interface TestInfoLike {
  titlePath: string[];
  status?: string | undefined;
  expectedStatus: string;
  annotations: { type: string; description?: string }[];
  errors: { message?: string | undefined }[];
  attach(name: string, options: { body: string; contentType: string }): Promise<void>;
}

/** Name of a test's session: the non-empty parts of its title path (file and titles). */
export function sessionName(titlePath: readonly string[]): string {
  return titlePath.filter((part) => part !== '').join(' › ');
}

/**
 * The marker a failed test leaves in its session (docs/usage/client.md#sessions-and-the-transcript):
 * how it ended and its first error, without terminal colours, blank lines and the lists that repeat
 * the speech log or Playwright's steps. Cut to the marker limit.
 */
export function failureLabel(testInfo: Pick<TestInfoLike, 'status' | 'errors'>): string {
  const outcome = OUTCOMES[testInfo.status ?? ''] ?? 'failed';
  const [first = [], second = []] = testInfo.errors
    .map((error) => errorLines(error.message ?? ''))
    .filter((lines) => lines.length > 0);
  // A test timeout says little by itself: the error of what it interrupted comes next.
  const onlyTimeout = testInfo.status === 'timedOut' && first[0]?.startsWith('Test timeout of');
  const [headline, ...details] = onlyTimeout ? [...first, ...second] : first;
  const label = [
    headline === undefined ? `Test ${outcome}` : `Test ${outcome}: ${headline.trim()}`,
    ...details,
  ].join('\n');
  return label.length <= API_LIMITS.markerLength
    ? label
    : `${label.slice(0, API_LIMITS.markerLength - 1)}…`;
}

/** Where a list starts that the marker leaves out: Playwright's steps, or what was said. */
const LEFT_OUT = /^(call log:|said( after .*| in \d+ steps)?( \(.*\))?:$)/i;
/** `SpeechTimeoutError` appends the speech it saw, on the line of its message. */
const SPEECH_SEEN = /\s*Speech seen \(\d+\):$/;

function errorLines(message: string): string[] {
  const lines: string[] = [];
  for (const line of stripVTControlCharacters(message).split(/\r?\n/)) {
    if (LEFT_OUT.test(line.trim())) break;
    const kept = line.trimEnd().replace(SPEECH_SEEN, '');
    if (kept !== '') lines.push(kept);
    if (SPEECH_SEEN.test(line.trimEnd())) break;
  }
  return lines;
}

const OUTCOMES: Partial<Record<string, string>> = {
  failed: 'failed',
  timedOut: 'timed out',
  interrupted: 'interrupted',
  passed: 'passed, but was expected to fail',
};

/**
 * One session per test (docs/usage/client.md#playwright-fixture): starts it, runs the test body
 * (`use`), marks a failure in it, ends it and attaches the transcript. The buffer is not cleared.
 *
 * There is one screen reader, so a session that replaced another client's, or that is no longer
 * current at the end, is reported in the test (an annotation and a warning). Only its own session
 * is ended.
 *
 * Only the start can fail the test. What comes after it reads a diagnostic and cleans up, so a
 * failure there is a warning: it must not fail a test that passed, nor hide why one failed.
 */
export async function withTestSession(
  speech: Pick<SpeechCapture, 'startSession' | 'getSpeech' | 'endSession' | 'sessions' | 'mark'>,
  testInfo: TestInfoLike,
  options: {
    run: string;
    attach: AttachMode;
    markFailures: boolean;
    warn: (message: string) => void;
  },
  use: () => Promise<void>,
): Promise<void> {
  const { warn } = options;
  const session = await speech.startSession(sessionName(testInfo.titlePath), { run: options.run });
  if (session.replaced) {
    report(
      testInfo,
      warn,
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
    const ownership = await ownershipOf(speech, session, warn);
    // Only into its own session, and before the read, so the transcript shows it too.
    if (failed && options.markFailures && ownership.state === 'own') {
      await attempt(warn, 'mark the failure in the speech log', () =>
        markFailure(speech, failureLabel(testInfo)),
      );
    }
    // Read before ending: speech after the end belongs to no session.
    let transcript: string | undefined;
    if (wantsTranscript) {
      transcript =
        ownership.state === 'restarted' ? RESTARTED : await transcriptOf(speech, session, warn);
    }
    let lost = whyLost(session, ownership);
    if (ownership.state === 'own') {
      const { end } = ownership;
      await attempt(warn, 'end the speech session', async () => {
        if (!(await speech.endSession({ session: end }))) {
          lost ??= `Session ${end} stopped being current while the test ended.`;
        }
      });
    }
    if (lost !== undefined) report(testInfo, warn, 'speech-session-lost', lost);
    if (transcript !== undefined) {
      await attempt(warn, 'attach the speech transcript', () =>
        testInfo.attach('speech-transcript', { body: transcript, contentType: 'text/plain' }),
      );
    }
  }
}

/**
 * Marks the failure as an `error` marker. A bridge before API 1.37 refuses the level
 * (`field: level`): it gets a plain marker, which still says what failed.
 */
async function markFailure(speech: Pick<SpeechCapture, 'mark'>, label: string): Promise<void> {
  try {
    await speech.mark(label, { level: 'error' });
  } catch (error) {
    if (!(error instanceof BridgeHttpError && error.details?.['field'] === 'level')) throw error;
    await speech.mark(label);
  }
}

const RESTARTED = '(speech transcript not available: the bridge restarted during the test)';

/** Whose session is current as the test ends. */
async function ownershipOf(
  speech: Pick<SpeechCapture, 'sessions'>,
  session: Session,
  warn: (message: string) => void,
): Promise<SessionOwnership> {
  let list: SessionList;
  try {
    list = await speech.sessions();
  } catch (error) {
    couldNot(warn, 'check whose session is current', error);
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
function report(
  testInfo: TestInfoLike,
  warn: (message: string) => void,
  type: string,
  description: string,
): void {
  testInfo.annotations.push({ type, description });
  warn(`screenreader-speech-capture: ${description}`);
}

/**
 * The session's speech and markers (the bridge's for native input among them) as the attachment
 * shows them. Never rejects: if the speech can't be read, the
 * text says why.
 */
async function transcriptOf(
  speech: Pick<SpeechCapture, 'getSpeech'>,
  session: Session,
  warn: (message: string) => void,
): Promise<string> {
  try {
    let entries: SpeechEntry[];
    // Goes before the speech, because its start is what is missing.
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
    const lines = entries.map(taggedText);
    if (!entries.some(isSpeech)) lines.push('(no speech)');
    return `${note}${lines.join('\n')}`;
  } catch (error) {
    couldNot(warn, 'read the speech transcript', error);
    // The bridge knows every id of its own run: one it doesn't know is from before a restart.
    if (error instanceof BridgeHttpError && error.kind === 'not-found') return RESTARTED;
    return `(speech transcript not available: ${errorMessage(error)})`;
  }
}

/** Runs a step of the teardown; a failure is only warned about. */
async function attempt(
  warn: (message: string) => void,
  what: string,
  step: () => Promise<unknown>,
): Promise<void> {
  try {
    await step();
  } catch (error) {
    couldNot(warn, what, error);
  }
}

function couldNot(warn: (message: string) => void, what: string, error: unknown): void {
  warn(`screenreader-speech-capture: could not ${what}: ${errorMessage(error)}`);
}
