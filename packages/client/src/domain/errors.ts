import { errorMessage } from '@screenreader-speech-capture/shared/rules';
import { describeFocused, type FocusedElement, type WalkStep } from './key-walk.js';
import type { ForegroundWindow } from './native-input.js';
import { speechText, type SpeechEntry } from './speech-entry.js';

/** The last entries a {@link SpeechTimeoutError} message lists; `entries` holds them all. */
export const SEEN_IN_MESSAGE = 20;

/**
 * A wait ended without a match. `entries` holds the speech seen while waiting, oldest first.
 * `truncated`: some of the speech it should have looked at is gone (a full buffer, a restart), so
 * the match may have been among it. `reason` is the message without the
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

  constructor(
    message: string,
    readonly entries: SpeechEntry[],
    { truncated = false, startSeq, hint = TRUNCATED_HINT, window }: SpeechTimeoutDetails = {},
  ) {
    const reason = truncated && hint !== null ? `${message}; ${hint}` : message;
    super(`${reason}. ${seenSpeech(entries)}`);
    this.reason = reason;
    this.truncated = truncated;
    if (startSeq !== undefined) this.startSeq = startSeq;
    if (window !== undefined) this.window = window;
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
}

function seenSpeech(entries: SpeechEntry[]): string {
  if (entries.length === 0) return 'No speech arrived.';
  const shown = entries.slice(-SEEN_IN_MESSAGE);
  const earlier = entries.length - shown.length;
  const lines = shown.map(
    ({ seq, kind, text }) => `  #${seq} ${kind === 'marker' ? '[marker] ' : ''}${text}`,
  );
  if (earlier > 0) lines.unshift(`  … ${earlier} earlier (in error.entries)`);
  return `Speech seen (${entries.length}):\n${lines.join('\n')}`;
}

/**
 * Why a walk with a key ended without reaching its end: `silent`, a press said nothing; `timeout`,
 * its speech didn't pause (`cause` is the `SpeechTimeoutError`); `failed`, the press failed
 * otherwise (`cause` is its error); `end-not-reached`, `max` presses passed without `until`.
 */
export type KeyWalkFailure = 'silent' | 'timeout' | 'failed' | 'end-not-reached';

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
  until?: string | RegExp | undefined;
  cause?: unknown;
}

/**
 * A walk with a key (`walkKeys` of the Playwright fixture) ended without reaching its end: a press
 * said nothing, its speech didn't pause, it failed, or `max` presses passed without `until`.
 * `steps` holds every press before, so the message can show the walk's transcript; `reason` is
 * the message without it. `cause` is the error of the press, if it had one.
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
  readonly reason: string;

  constructor({ failure, key, max, steps, entries = [], focused, until, cause }: KeyWalkDetails) {
    const press = failure === 'end-not-reached' ? steps.length : steps.length + 1;
    const reason =
      failure === 'end-not-reached'
        ? `Walk with ${key} did not reach ${typeof until === 'string' ? JSON.stringify(until) : String(until)} within ${max} presses`
        : `Walk with ${key} stopped at press ${press} of at most ${max}: ${pressFailure(failure, cause)}`;
    const lines = steps.map((step, i) => stepLine(i + 1, JSON.stringify(step.text), step.focused));
    if (failure !== 'end-not-reached') {
      lines.push(stepLine(press, lastPress(failure, entries), focused));
    }
    const shown = lines.slice(-SEEN_IN_MESSAGE);
    if (lines.length > shown.length) {
      shown.unshift(`  … ${lines.length - shown.length} earlier (in error.steps)`);
    }
    super(
      `${reason}.\nSteps (${steps.length}):\n${shown.join('\n')}`,
      cause === undefined ? undefined : { cause },
    );
    this.failure = failure;
    this.key = key;
    this.press = press;
    this.steps = steps;
    this.entries = entries;
    if (focused !== undefined) this.focused = focused;
    this.reason = reason;
  }
}

function pressFailure(failure: KeyWalkFailure, cause: unknown): string {
  if (failure === 'silent') return 'it said nothing';
  if (cause instanceof SpeechTimeoutError) return cause.reason;
  return errorMessage(cause);
}

function lastPress(failure: KeyWalkFailure, entries: SpeechEntry[]): string {
  if (failure === 'failed') return '(failed)';
  const said = entries.length === 0 ? '(no speech)' : JSON.stringify(speechText(entries));
  return failure === 'timeout' ? `${said} (did not pause)` : said;
}

function stepLine(press: number, said: string, focused: FocusedElement | undefined): string {
  const focus = focused === undefined ? '' : ` (focus: ${describeFocused(focused)})`;
  return `  ${press} ${said}${focus}`;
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
  'some speech was dropped (the bridge restarted, or its buffer was full: raise buffer.maxEntries)';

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
 * (docs/usage/playwright-mcp.md#version).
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
    options?: ErrorOptions & { inputMayHaveBeenSent?: boolean },
  ) {
    const cause = describeCause(options?.cause);
    const reason = cause ? ` (${cause})` : '';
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
 * What a {@link BridgeHttpError} means to the caller:
 * - `rejected`: the bridge refused the request; the same one fails again.
 * - `not-found`: what the request names doesn't exist (also an endpoint an older bridge lacks).
 * - `input-disabled`: the bridge can't do native input.
 * - `unavailable`: not ready for the request now, for example still starting.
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

/** What the bridge answers a request for the current session when there is none. */
export function noCurrentSession(): BridgeHttpError {
  return new BridgeHttpError(404, 'NOT_FOUND', 'No session is current', { kind: 'not-found' });
}

function describeCause(cause: unknown): string | undefined {
  if (!(cause instanceof Error)) return undefined;
  // fetch wraps the socket error: `TypeError: fetch failed` with `cause: { code: 'ECONNREFUSED' }`.
  const inner: unknown = cause.cause;
  if (typeof inner === 'object' && inner !== null && 'code' in inner) return String(inner.code);
  // For example `bad port` for a port fetch refuses to use, or a timeout's abort reason.
  return inner instanceof Error ? inner.message : cause.message;
}

/** The config file or a configured value is invalid, or the file can't be read or written. */
export class ClientConfigError extends Error {
  override name = 'ClientConfigError';
}
