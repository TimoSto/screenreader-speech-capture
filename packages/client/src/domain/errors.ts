import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import { describeFocused, type FocusedElement, type WalkStep } from './key-walk.js';
import type { ForegroundWindow, ScreenPoint } from './native-input.js';
import { describePattern, type SayPattern } from './say-pattern.js';
import { speechText, taggedText, type SpeechEntry } from './speech-entry.js';

/** The last entries a {@link SpeechTimeoutError} message lists; `entries` holds them all. */
export const SEEN_IN_MESSAGE = 20;

/**
 * A wait ended without a match. `entries` holds the speech seen while waiting, oldest first.
 * `truncated`: some of the speech it should have looked at is gone (a full buffer, a restart, for
 * `record` also a clear), so the match may have been among it. `reason` is the message without the
 * speech; `message` lists the last {@link SEEN_IN_MESSAGE} entries too, so a test report shows
 * what was said instead.
 */
export class SpeechTimeoutError extends Error {
  override name = 'SpeechTimeoutError';
  readonly reason: string;
  readonly truncated: boolean;
  /** From `recordKeys` / `recordClick`: the last `seq` before the input. */
  readonly startSeq?: number;
  /** From `recordKeys` / `recordClick`: the window the input went to (`InputResult.window`). */
  readonly window?: ForegroundWindow | null;
  /** From `recordClick`: where the click landed. */
  readonly point?: ScreenPoint;

  constructor(
    message: string,
    readonly entries: SpeechEntry[],
    {
      truncated = false,
      startSeq,
      hint = TRUNCATED_HINT,
      window,
      point,
    }: SpeechTimeoutDetails = {},
  ) {
    const reason = truncated && hint !== null ? `${message}; ${hint}` : message;
    super(`${reason}. ${seenSpeech(entries)}`);
    this.reason = reason;
    this.truncated = truncated;
    if (startSeq !== undefined) this.startSeq = startSeq;
    if (window !== undefined) this.window = window;
    if (point !== undefined) this.point = point;
  }
}

/** What a {@link SpeechTimeoutError} knows besides its message and the speech seen. */
export interface SpeechTimeoutDetails {
  /** Some of the speech the wait should have looked at is gone. Default `false`. */
  truncated?: boolean | undefined;
  /** From `recordKeys` / `recordClick`: the last `seq` before the input. */
  startSeq?: number | undefined;
  /**
   * What to add to the message when `truncated` (default {@link TRUNCATED_HINT}); `null`: the
   * message already says why.
   */
  hint?: string | null | undefined;
  /** From `recordKeys` / `recordClick`: the window the input went to (`InputResult.window`). */
  window?: ForegroundWindow | null | undefined;
  /** From `recordClick`: where the click landed. */
  point?: ScreenPoint | undefined;
}

function seenSpeech(entries: SpeechEntry[]): string {
  if (entries.length === 0) return 'No speech arrived.';
  const shown = entries.slice(-SEEN_IN_MESSAGE);
  const earlier = entries.length - shown.length;
  const lines = shown.map((entry) => `  #${entry.seq} ${taggedText(entry)}`);
  if (earlier > 0) lines.unshift(`  … ${earlier} earlier (in error.entries)`);
  return `Speech seen (${entries.length}):\n${lines.join('\n')}`;
}

/**
 * Why a walk with a key ended without reaching its end: `silent`, a press said nothing; `timeout`,
 * its speech didn't pause (`cause` is the `SpeechTimeoutError`); `failed`, the press failed
 * otherwise (`cause` is its error); `end-not-reached`, `max` presses passed without `until`;
 * `mismatch`, a stop of `expectWalk` wasn't met: its speech missed a pattern (`missing`), said one it
 * must not (`unwanted`), is incomplete (`truncated`), so that a `sayNot` can't be ruled out, or its
 * `check` failed (`checkError`, also `cause`).
 */
export type KeyWalkFailure = 'silent' | 'timeout' | 'failed' | 'end-not-reached' | 'mismatch';

/** What a {@link KeyWalkError} knows. */
export interface KeyWalkDetails {
  failure: KeyWalkFailure;
  /** The key of the walk, as it was given. */
  key: string;
  max: number;
  /** The presses that spoke, in order: `steps[0]` is press 1. */
  steps: WalkStep[];
  /** What the press that ended the walk said: the speech that didn't pause. Default none. */
  entries?: SpeechEntry[] | undefined;
  /** The focused element after the press that ended the walk, when it was read. */
  focused?: FocusedElement | undefined;
  /** `until` of the walk, for `end-not-reached`. */
  until?: SayPattern | undefined;
  /** The `label` of the stop that ended an `expectWalk`, when it has one. */
  label?: string | undefined;
  /** The `note` of the stop that ended an `expectWalk`. */
  note?: string | undefined;
  /** For `mismatch`: the patterns of `say` the press didn't match. Default none. */
  missing?: readonly SayPattern[] | undefined;
  /** For `mismatch`: the patterns of `sayNot` the press matched. Default none. */
  unwanted?: readonly SayPattern[] | undefined;
  /** For `mismatch`: the patterns of `sayNot` the missing speech may have said. Default none. */
  unsettled?: readonly SayPattern[] | undefined;
  /** Some speech of the last press is missing (`end-not-reached`: of any press). Default `false`. */
  truncated?: boolean | undefined;
  /**
   * In an `expectWalk` whose stops press other keys than `key`: the key of each press, the one that
   * ended the walk included, so the message names them. Missing: every press was `key`.
   */
  pressKeys?: readonly string[] | undefined;
  /** For `mismatch`: what the stop's `check` threw; `undefined`, it passed or there was none. */
  checkError?: unknown;
  cause?: unknown;
}

/**
 * A walk with a key (`walkKeys` / `expectWalk` of the Playwright fixture) ended without reaching
 * its end: a press said nothing, its speech didn't pause, it failed, `max` presses passed without
 * `until`, or a stop of `expectWalk` wasn't met. `steps` holds every press before, so the message
 * can show the walk's transcript; `reason` is the message without it. `cause` is the error of the
 * press (or of the stop's `check`), if it had one.
 */
export class KeyWalkError extends Error {
  override name = 'KeyWalkError';
  readonly failure: KeyWalkFailure;
  readonly key: string;
  /** The press that ended the walk, from 1; `max` for `end-not-reached`. */
  readonly press: number;
  readonly steps: WalkStep[];
  /** What press `press` said: the speech that didn't pause; empty otherwise. */
  readonly entries: SpeechEntry[];
  /** The focused element after press `press`, when it was read. */
  readonly focused?: FocusedElement;
  /** The `label` of the stop of `expectWalk` that ended the walk, when it has one. */
  readonly label?: string;
  /** For `mismatch`: the patterns of the stop's `say` that press `press` didn't match. */
  readonly missing: readonly SayPattern[];
  /** For `mismatch`: the patterns of the stop's `sayNot` that press `press` matched. */
  readonly unwanted: readonly SayPattern[];
  /**
   * Some of the speech of press `press` is missing (for `end-not-reached`: of any press), so what
   * the walk looked for, or must not hear, may have been in it.
   */
  readonly truncated: boolean;
  /** For `mismatch`: what the stop's `check` threw, when it failed. */
  readonly checkError?: unknown;
  readonly reason: string;

  constructor(details: KeyWalkDetails) {
    const { failure, key, max, steps, entries = [], focused, until, label, note } = details;
    const {
      missing = [],
      unwanted = [],
      checkError,
      cause,
      pressKeys,
      truncated = false,
    } = details;
    const press = failure === 'end-not-reached' ? steps.length : steps.length + 1;
    const pressKey = pressKeys?.[press - 1];
    const named = [
      ...(pressKey !== undefined && pressKey !== key ? [pressKey] : []),
      ...(label === undefined ? [] : [JSON.stringify(label)]),
    ];
    const stop = named.length === 0 ? '' : ` (${named.join(', ')})`;
    /** `Enter ` before a press's line in a walk of several keys. */
    const keyOf = (n: number) => (pressKeys === undefined ? '' : `${pressKeys[n - 1] ?? key} `);
    const ended =
      failure === 'end-not-reached'
        ? `Walk with ${key} did not reach ${until === undefined ? 'its end' : describePattern(until)} within ${max} presses`
        : `Walk with ${key} stopped at press ${press} of at most ${max}${stop}: ${pressFailure(details)}`;
    const reason = gapMatters(details) ? `${ended}; ${TRUNCATED_HINT}` : ended;
    const lines = steps.map((step, i) =>
      stepLine(i + 1, keyOf(i + 1) + JSON.stringify(step.text), step.focused),
    );
    if (failure !== 'end-not-reached') {
      lines.push(stepLine(press, keyOf(press) + lastPress(failure, entries), focused));
    }
    const shown = lines.slice(-SEEN_IN_MESSAGE);
    if (lines.length > shown.length) {
      shown.unshift(`  … ${lines.length - shown.length} earlier (in error.steps)`);
    }
    const parts = [`${reason}.`];
    if (note !== undefined) parts.push(`Note: ${note}`);
    parts.push(`Steps (${steps.length}):`, ...shown);
    if (checkError !== undefined) parts.push('Check:', indent(errorMessage(checkError)));
    super(parts.join('\n'), cause === undefined ? undefined : { cause });
    this.failure = failure;
    this.key = key;
    this.press = press;
    this.steps = steps;
    this.entries = entries;
    if (focused !== undefined) this.focused = focused;
    if (label !== undefined) this.label = label;
    this.missing = missing;
    this.unwanted = unwanted;
    this.truncated = truncated;
    if (checkError !== undefined) this.checkError = checkError;
    this.reason = reason;
  }
}

/**
 * Whether the reason has to name the missing speech: it may hold what the walk looked for or must not
 * hear. Not for a `timeout`, whose cause names it, and not for what was heard or a failed `check`.
 */
function gapMatters(details: KeyWalkDetails): boolean {
  const { failure, truncated = false, missing = [], unsettled = [] } = details;
  if (!truncated || failure === 'timeout') return false;
  return failure !== 'mismatch' || missing.length > 0 || unsettled.length > 0;
}

function pressFailure(details: KeyWalkDetails): string {
  const { failure, cause, missing = [], unwanted = [], unsettled = [], checkError } = details;
  if (failure === 'mismatch') {
    const failed: string[] = [];
    if (missing.length > 0) {
      failed.push(`the speech did not match ${missing.map(describePattern).join(', ')}`);
    }
    if (unwanted.length > 0) {
      failed.push(`the speech said ${unwanted.map(describePattern).join(', ')}, which it must not`);
    }
    if (unsettled.length > 0) {
      failed.push(
        `can't tell whether the speech said ${unsettled.map(describePattern).join(', ')}, which it must not`,
      );
    }
    if (checkError !== undefined) {
      failed.push(`the check failed: ${errorMessage(checkError).split('\n', 1)[0]!.trim()}`);
    }
    return failed.join('; ');
  }
  if (failure === 'silent') return 'it said nothing';
  if (cause instanceof SpeechTimeoutError) return cause.reason;
  return errorMessage(cause);
}

function lastPress(failure: KeyWalkFailure, entries: SpeechEntry[]): string {
  if (failure === 'failed') return '(failed)';
  const said = entries.length === 0 ? '(no speech)' : JSON.stringify(speechText(entries));
  return failure === 'timeout' ? `${said} (did not pause)` : said;
}

function indent(text: string): string {
  return text
    .split('\n')
    .map((line) => (line === '' ? line : `  ${line}`))
    .join('\n');
}

function stepLine(press: number, said: string, focused: FocusedElement | undefined): string {
  const focus = focused === undefined ? '' : ` (focus: ${describeFocused(focused)})`;
  return `  ${press} ${said}${focus}`;
}

/** One ask of `sayAtFocus` that didn't say it all. */
export interface FocusAsk {
  /** What it said; empty: nothing. */
  entries: SpeechEntry[];
  /** Its speech didn't pause, so there is no recording of it. */
  timedOut: boolean;
}

/**
 * `sayAtFocus` of the Playwright fixture asked the screen reader for the focused element `tries`
 * times and no answer said every pattern. `asks` holds each answer, oldest first; `cause` is the
 * `SpeechTimeoutError` of the last ask whose speech didn't pause, if one didn't.
 */
export class SayAtFocusError extends Error {
  override name = 'SayAtFocusError';

  constructor(
    /** The key that asked, as it was given. */
    readonly key: string,
    readonly say: readonly SayPattern[],
    readonly asks: readonly FocusAsk[],
    options?: ErrorOptions,
  ) {
    const times = asks.length === 1 ? '1 ask' : `${asks.length} asks`;
    const lines = asks.map(({ entries, timedOut }, i) => {
      const said = entries.length === 0 ? '(no speech)' : JSON.stringify(speechText(entries));
      return `  ${i + 1} ${said}${timedOut ? ' (did not pause)' : ''}`;
    });
    super(
      [
        `The focus did not say ${say.map(describePattern).join(', ')} in ${times} with ${key}.`,
        `Said:`,
        ...lines,
      ].join('\n'),
      options,
    );
  }
}

/**
 * `getSpeech` / `getText` without `allowTruncated`: some of the speech asked for is gone (a full
 * buffer, a restart), so the read would be incomplete. `entries` holds what is left, oldest first.
 */
export class SpeechTruncatedError extends Error {
  override name = 'SpeechTruncatedError';

  constructor(
    /** The `since` of the read. */
    readonly since: number,
    readonly entries: SpeechEntry[],
  ) {
    super(
      `Speech after seq ${since} is incomplete: ${TRUNCATED_HINT}. ` +
        'Pass allowTruncated: true to read what is left.',
    );
  }
}

/** The message of a {@link SpeechTimeoutError} when speech didn't pause. */
export function silenceFailure(quietFor: number, timeout: number): string {
  return `Speech did not pause for ${quietFor} ms within ${timeout} ms`;
}

/** Why a wait or recording may have missed speech, and what to do about it. */
export const TRUNCATED_HINT =
  'some speech was dropped (the bridge restarted, the speech was cleared, or the buffer was full: ' +
  'raise buffer.maxEntries)';

/** The page's window geometry could not be read, or the target element isn't on screen. */
export class FocusError extends Error {
  override name = 'FocusError';
}

/** `waitForReady` timed out: the bridge was not reachable or not `ready` in time. */
export class BridgeNotReadyError extends Error {
  override name = 'BridgeNotReadyError';
}

/** The bridge speaks another major version of the HTTP API (docs/usage/http-api.md#versioning). */
export class IncompatibleBridgeError extends Error {
  override name = 'IncompatibleBridgeError';

  constructor(
    /** `bridge.apiVersion` reported by the bridge. */
    readonly bridgeApiVersion: string,
    /** The API version this client was built for. */
    readonly clientApiVersion: string,
  ) {
    super(
      `The bridge speaks API ${bridgeApiVersion}, this client API ${clientApiVersion}: the major ` +
        'versions must match. Update the older of the two (they are released separately).',
    );
  }
}

/**
 * The Playwright fixture runs another Playwright than the bridge's server, which would refuse it
 * (docs/usage/playwright-server.md#version).
 */
export class PlaywrightVersionError extends Error {
  override name = 'PlaywrightVersionError';

  constructor(
    /** `playwright.version` reported by the bridge. */
    readonly serverVersion: string,
    /** The `@playwright/test` version that runs the tests. */
    readonly localVersion: string,
  ) {
    super(
      `This project runs Playwright ${localVersion}, the bridge's Playwright server runs ` +
        `${serverVersion}: major and minor must match. Install @playwright/test@${serverVersion} ` +
        `here, or set the bridge to ${localVersion} (--playwright-version or ` +
        'playwright.version) and restart it.',
    );
  }
}

/** No connection to the bridge (wrong URL, bridge not running, network), or no answer from it. */
export class BridgeUnreachableError extends Error {
  override name = 'BridgeUnreachableError';

  /**
   * Keys or a click may have reached the bridge before the connection failed: check what happened
   * before sending them again. `false` for every other request, and when no connection was made.
   */
  readonly inputMayHaveBeenSent: boolean;

  constructor(
    readonly url: string,
    options?: ErrorOptions & {
      inputMayHaveBeenSent?: boolean;
      /** What went wrong, for the message. */
      causeText?: string | undefined;
    },
  ) {
    const reason = options?.causeText ? ` (${options.causeText})` : '';
    const maybeSent = options?.inputMayHaveBeenSent === true;
    super(
      maybeSent
        ? `No answer from the bridge at ${url}${reason}. The input may have been sent: check ` +
            'what happened before sending it again'
        : `The bridge at ${url} is not reachable${reason}`,
      options,
    );
    this.inputMayHaveBeenSent = maybeSent;
  }
}

/**
 * `BridgeHttpError.code` when the bridge's answer doesn't match the API contract: a wrong
 * version, a proxy, a bug. Asking again won't help.
 */
export const INVALID_RESPONSE = 'INVALID_RESPONSE';

/**
 * What a {@link BridgeHttpError} means to the caller. New kinds may appear, so handle the others too:
 * - `rejected`: the bridge refused the request; the same one fails again.
 * - `not-found`: what the request names doesn't exist (also an endpoint an older bridge lacks).
 * - `input-disabled`: the bridge can't do native input.
 * - `unavailable`: not ready for the request now, for example still starting, or a `408` or `429`.
 * - `failed`: the bridge, or something in front of it, failed to answer the request.
 * - `invalid-response`: the answer doesn't match the API contract; asking again won't help.
 */
export type BridgeErrorKind =
  'rejected' | 'not-found' | 'input-disabled' | 'unavailable' | 'failed' | 'invalid-response';

/** The bridge answered with an error (docs/usage/http-api.md#errors). */
export class BridgeHttpError extends Error {
  override name = 'BridgeHttpError';
  /** The bridge's message, without the status, the code and the hint. */
  readonly reason: string;

  readonly details?: Record<string, unknown>;
  /** What happened, independent of HTTP. */
  readonly kind: BridgeErrorKind;

  constructor(
    readonly status: number,
    /** Machine-readable code, for example `INVALID_REQUEST`. New codes may appear. */
    readonly code: string,
    message: string,
    { details, hint, kind = 'rejected' }: BridgeHttpErrorDetails = {},
  ) {
    super(`${message} (HTTP ${status}, ${code})${hint === undefined ? '' : `. ${hint}`}`);
    this.reason = message;
    if (details !== undefined) this.details = details;
    this.kind = kind;
  }
}

/** What a {@link BridgeHttpError} knows besides status, code and message. */
export interface BridgeHttpErrorDetails {
  details?: Record<string, unknown> | undefined;
  /** What to do about it, appended to the message: for example to update an older bridge. */
  hint?: string | undefined;
  /** What happened, independent of HTTP. Default `rejected`. */
  kind?: BridgeErrorKind | undefined;
}

/**
 * A test asked for a key that its screen reader has no key for (`keys.nextLink` with JAWS): pressing
 * another screen reader's key would test something else. Ask `keys.supports` to skip instead.
 */
export class ScreenReaderKeyError extends Error {
  override name = 'ScreenReaderKeyError';
  constructor(
    readonly screenReader: string,
    readonly command: string,
  ) {
    super(
      `${screenReader.toUpperCase()} has no key for ${command}: ask keys.supports('${command}') ` +
        'to skip the test for such a screen reader',
    );
  }
}

/** The config file or a configured value is invalid, or the file can't be read or written. */
export class ClientConfigError extends Error {
  override name = 'ClientConfigError';
}
