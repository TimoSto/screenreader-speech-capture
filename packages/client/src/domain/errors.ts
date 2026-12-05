import type { ForegroundWindow } from './native-input.js';
import type { SpeechEntry } from './speech-entry.js';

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

/** `error` as an `Error`: what is thrown need not be one. */
export function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

/** What `error` says: its message, or the value as text. For failures that are expected. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** `error` with its stack, for a log line or report about a failure nobody expected. */
export function errorDetail(error: unknown): string {
  return error instanceof Error ? (error.stack ?? String(error)) : String(error);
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
