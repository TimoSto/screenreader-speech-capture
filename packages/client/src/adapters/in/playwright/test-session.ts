// What the session of a test (the TestSessions use case) takes from Playwright's `TestInfo`.
import { stripVTControlCharacters } from 'node:util';
import { API_LIMITS } from '@screenreader-speech-capture/shared/rules';
import type {
  TestSessionOptions,
  TestSessions,
} from '../../../application/ports/in/test-sessions.js';

/** The parts of Playwright's `TestInfo` the session handling needs. */
export interface TestInfoLike {
  titlePath: string[];
  status?: string | undefined;
  expectedStatus: string;
  annotations: { type: string; description?: string }[];
  errors: { message?: string | undefined }[];
  attach(name: string, options: { body: string; contentType: string }): Promise<void>;
}

/**
 * Name of a test's session: the non-empty parts of its title path (file and titles). Cut to the
 * name limit: the bridge refuses a longer one.
 */
export function sessionName(titlePath: readonly string[]): string {
  return cut(titlePath.filter((part) => part !== '').join(' › '), API_LIMITS.sessionLabelLength);
}

/** `text`, or its start and `…` if it is longer than `limit`. Never half of a two-unit character. */
function cut(text: string, limit: number): string {
  if (text.length <= limit) return text;
  return `${text.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/, '')}…`;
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
  return cut(label, API_LIMITS.markerLength);
}

/** Where a list starts that the marker leaves out: Playwright's or a walk's steps, or what was said. */
const LEFT_OUT = /^(call log:|steps \(\d+\):|said( after .*| in \d+ steps)?( \(.*\))?:)$/i;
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

/** Runs the test body in its session, with the report and the failure read from `testInfo`. */
export function withTestSession(
  sessions: TestSessions,
  testInfo: TestInfoLike,
  options: TestSessionOptions,
  use: () => Promise<void>,
): Promise<void> {
  return sessions.run(
    sessionName(testInfo.titlePath),
    options,
    {
      failed: () => testInfo.status !== undefined && testInfo.status !== testInfo.expectedStatus,
      failureLabel: () => failureLabel(testInfo),
      note: (type, description) => testInfo.annotations.push({ type, description }),
      attach: (transcript) =>
        testInfo.attach('speech-transcript', { body: transcript, contentType: 'text/plain' }),
    },
    use,
  );
}
