// The speech session of a test and the focus before it (docs/usage/client.md#playwright-fixture).
import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import {
  BridgeHttpError,
  SpeechTimeoutError,
  SpeechTruncatedError,
  TRUNCATED_HINT,
} from '../../domain/errors.js';
import { sessionOwnership, type SessionOwnership } from '../../domain/session-ownership.js';
import type { Session, SessionList } from '../../domain/session.js';
import { isSpeech, taggedText, type SpeechEntry } from '../../domain/speech-entry.js';
import type { SpeechCapture } from '../ports/in/speech-capture.js';
import type {
  SessionNote,
  TestSessionHooks,
  TestSessionOptions,
  TestSessions,
} from '../ports/in/test-sessions.js';
import type { Clock } from '../ports/out/clock.js';
import { Timer } from './follow-speech.js';

/**
 * How long all bridge calls after a test may take together. Well below Playwright's default timeout
 * of 30 s, so a bridge that stopped answering doesn't fail a passed test.
 */
export const TEARDOWN_BUDGET_MS = 10_000;

export interface TestSessionServiceDeps {
  speech: Pick<
    SpeechCapture,
    'startSession' | 'getSpeech' | 'endSession' | 'sessions' | 'mark' | 'record' | 'setCursor'
  >;
  clock: Clock;
  warn: (message: string) => void;
}

export class TestSessionService implements TestSessions {
  readonly #deps: TestSessionServiceDeps;

  constructor(deps: TestSessionServiceDeps) {
    this.#deps = deps;
  }

  async run(
    name: string,
    options: TestSessionOptions,
    hooks: TestSessionHooks,
    use: () => Promise<void>,
  ): Promise<void> {
    const { speech } = this.#deps;
    const session = await speech.startSession(name, { run: options.run });
    if (session.replaced) {
      this.#note(
        hooks,
        'speech-session-replaced',
        `This test's session replaced ${describe(session.replaced)}. Two clients share one screen ` +
          'reader, or an earlier run left it open.',
      );
    }
    try {
      await use();
    } finally {
      await this.#finish(session, options, hooks);
    }
  }

  async drainFocus(focus: () => Promise<void>): Promise<void> {
    const { speech, warn } = this.#deps;
    try {
      await speech.record(focus);
    } catch (error) {
      if (!(error instanceof SpeechTimeoutError)) throw error;
      const last = error.entries.at(-1);
      if (last !== undefined) speech.setCursor(last.seq);
      warn(
        `speech went on after focusing the browser, so the test's ` +
          `first waits may match it. ${error.reason}`,
      );
    }
  }

  /** Marks a failure, reads the transcript and ends the session, within {@link TEARDOWN_BUDGET_MS}. */
  async #finish(
    session: Session,
    options: TestSessionOptions,
    hooks: TestSessionHooks,
  ): Promise<void> {
    const { speech, clock, warn } = this.#deps;
    const budget = new AbortController();
    const { signal } = budget;
    const timer = new Timer(clock, () =>
      budget.abort(
        new Error(`the bridge took longer than the ${TEARDOWN_BUDGET_MS / 1000} s for the cleanup`),
      ),
    );
    timer.set(TEARDOWN_BUDGET_MS);
    try {
      const failed = hooks.failed();
      const wantsTranscript =
        options.attach === 'always' || (options.attach === 'on-failure' && failed);
      const ownership = await ownershipOf(speech, session, warn, signal);
      // Only into its own session, and before the read, so the transcript shows it too.
      if (failed && options.markFailures && ownership.state === 'own') {
        await attempt(warn, 'mark the failure in the speech log', () =>
          speech.mark(hooks.failureLabel(), { level: 'error', signal }),
        );
      }
      // Read before ending: speech after the end belongs to no session.
      let transcript: string | undefined;
      if (wantsTranscript) {
        transcript =
          ownership.state === 'restarted'
            ? RESTARTED
            : await transcriptOf(speech, session, warn, signal);
      }
      let lost = whyLost(session, ownership);
      if (ownership.state === 'own') {
        const { end } = ownership;
        await attempt(warn, 'end the speech session', async () => {
          if (!(await speech.endSession({ session: end, signal }))) {
            lost ??= `Session ${end} stopped being current while the test ended.`;
          }
        });
      }
      if (lost !== undefined) this.#note(hooks, 'speech-session-lost', lost);
      if (transcript !== undefined) {
        await attempt(warn, 'attach the speech transcript', () => hooks.attach(transcript));
      }
    } finally {
      timer.stop();
    }
  }

  /** Shows a problem with the session in the test's report and output. */
  #note(hooks: TestSessionHooks, type: SessionNote, description: string): void {
    hooks.note(type, description);
    this.#deps.warn(description);
  }
}

const RESTARTED = '(speech transcript not available: the bridge restarted during the test)';

/** Whose session is current as the test ends. */
async function ownershipOf(
  speech: Pick<SpeechCapture, 'sessions'>,
  session: Session,
  warn: (message: string) => void,
  signal: AbortSignal,
): Promise<SessionOwnership> {
  let list: SessionList;
  try {
    list = await speech.sessions({ signal });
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

/**
 * The session's speech and markers (the bridge's for native input among them) as the attachment
 * shows them. Never rejects: if the speech can't be read, the
 * text says why.
 */
async function transcriptOf(
  speech: Pick<SpeechCapture, 'getSpeech'>,
  session: Session,
  warn: (message: string) => void,
  signal: AbortSignal,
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
        signal,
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
  warn(`could not ${what}: ${errorMessage(error)}`);
}
