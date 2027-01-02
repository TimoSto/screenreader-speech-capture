import type { MarkerLevel } from '@screenreader-speech-capture/shared/rules';
import type { CallOptions } from '../../../domain/call-options.js';
import type { BridgeStatus } from '../../../domain/bridge-status.js';
import type { Session, SessionList, SessionRef, StartedSession } from '../../../domain/session.js';
import type { SpeechEntry } from '../../../domain/speech-entry.js';
import type { SpeechMatch } from '../../../domain/text-match.js';

export interface ClearOptions extends CallOptions {
  /**
   * Clear only this scope: the current session (its id or `'current'`) or `'none'` (the speech
   * outside any session). The session keeps running. `'active'`: the
   * current session, or everything when none is current.
   */
  session?: SessionRef | 'none' | undefined;
}

export interface GetSpeechOptions extends CallOptions {
  /** Only entries with `seq > since`. Default: the cursor. */
  since?: number | undefined;
  /**
   * At most this many entries (the oldest ones): an integer >= 1, omit it for no limit. Anything
   * else rejects with `RangeError`.
   */
  limit?: number | undefined;
  /** Include markers. Default `false`. */
  includeMarkers?: boolean | undefined;
  /**
   * Return what is left when some of the speech is missing: dropped because the bridge's buffer
   * was full, or `since` is from before a restart. Default `false`: the read throws
   * `SpeechTruncatedError` instead.
   */
  allowTruncated?: boolean | undefined;
  /**
   * Only entries of this session: its `id`, `'current'` (the session current when the request
   * arrives), or `'active'` (the current one, or all entries when none is current). Default: all
   * entries.
   */
  session?: SessionRef | undefined;
}

export interface GetTextOptions extends CallOptions {
  /** Only speech with `seq > since`. Default: the cursor. */
  since?: number | undefined;
  /** Between two entries. Default `'\n'`. */
  separator?: string | undefined;
  /** As for `getSpeech`: return what is left instead of throwing `SpeechTruncatedError`. */
  allowTruncated?: boolean | undefined;
  /**
   * Only entries of this session: its `id`, `'current'` (the session current when the request
   * arrives), or `'active'` (the current one, or all entries when none is current). Default: all
   * entries.
   */
  session?: SessionRef | undefined;
}

export interface WaitOptions extends CallOptions {
  /** Milliseconds. Default 5000. */
  timeout?: number | undefined;
  /** Search entries with `seq > since`. Default: the cursor. */
  since?: number | undefined;
  /** Ignore case and extra whitespace (strings and regular expressions; `{ words }` always does). */
  normalize?: boolean | undefined;
  /**
   * Only entries of this session: its `id`, `'current'` (the session current when the wait
   * starts; it stays that one even if another session starts meanwhile), or `'active'` (the same,
   * or all entries when none is current). Default: all entries.
   */
  session?: SessionRef | undefined;
}

export interface MarkOptions extends CallOptions {
  /** `error` for a marker that reports a failure. Default `info`. */
  level?: MarkerLevel | undefined;
}

export interface FindMarkerOptions extends CallOptions {
  /** Only this session's markers: its `id`, `'current'` or `'active'`. Default: all entries. */
  session?: SessionRef | undefined;
}

export interface StartSessionOptions extends CallOptions {
  /** Label that groups sessions, for example one per test run. */
  run?: string | undefined;
}

export interface SilenceOptions extends CallOptions {
  /** Milliseconds without new speech. Default 500. */
  quietFor?: number | undefined;
  /** Milliseconds. Default 10000, or `firstWithin + quietFor` if that is longer. */
  timeout?: number | undefined;
  /**
   * Speech with `seq > since` counts, also if it was said before the call, and the first of it may
   * take up to `firstWithin`. Unlike other waits' `since`, not defaulted to the cursor.
   */
  since?: number | undefined;
  /**
   * Milliseconds, counted from the call, the first speech may take; `quietFor` counts from it.
   * Default: 2000 with `since`; without either, silence is counted from the call.
   */
  firstWithin?: number | undefined;
}

export interface SilenceResult {
  /**
   * `silent`: nothing new for `quietFor` ms. `no-speech`: with `since` or `firstWithin`, nothing
   * was said in all of `firstWithin`.
   */
  status: 'silent' | 'no-speech';
}

export interface EndSessionOptions extends CallOptions {
  /**
   * End the current session only if it has this `id`, for example the one `startSession` returned.
   * Default (also `undefined`): whichever session is current.
   */
  session?: number | undefined;
}

export interface RecordOptions extends Pick<SilenceOptions, 'quietFor' | 'timeout' | 'signal'> {
  /**
   * Milliseconds the screen reader may take to start talking after `fn`; `quietFor` counts from
   * its first speech. If nothing is said in this time, the recording ends empty. Default 2000.
   */
  firstWithin?: number | undefined;
}

export interface ReadyOptions extends CallOptions {
  /**
   * Milliseconds. Default 120000. A probe still open then is cut off; each gets at least 1 s.
   */
  timeout?: number | undefined;
}

export interface OnSpeechOptions {
  /**
   * First replay the buffered entries with `seq > since`, then go on live. Default: only entries
   * that arrive after subscribing.
   */
  since?: number | undefined;
  /** Also deliver markers. Default `false`. */
  includeMarkers?: boolean | undefined;
  /** A session started or ended (`endedAt` is set when it ended). */
  onSession?: ((session: Session) => void) | undefined;
  /** The bridge's buffer was cleared. Not called for a clear sent while disconnected. */
  onClear?: (() => void) | undefined;
  /** Some entries of a replay are missing: dropped from the full buffer, or a restart. */
  onTruncated?: (() => void) | undefined;
  /**
   * A problem with the feed. With `retrying: true` the feed goes on: it reconnects by itself
   * (a lost connection) or the error came from one of the callbacks, thrown or, for an `async`
   * one, rejected with. With `retrying: false` it
   * has stopped for good (`IncompatibleBridgeError`, an HTTP `4xx` except `408` and `429`, an
   * invalid bridge URL or a `BridgeHttpError` with code `INVALID_RESPONSE`). Without `onError`,
   * the console warns when the feed stops and the first time a callback fails. Reconnects stay
   * quiet. A callback's failure after unsubscribing never reaches `onError`. The first one is
   * warned about in the same way.
   */
  onError?: ((error: Error, info: { retrying: boolean }) => void) | undefined;
}

export interface Recording<T> {
  result: T;
  /** Speech spoken while `fn` ran and until silence, oldest first. Empty: nothing was said. */
  entries: SpeechEntry[];
  /**
   * Where the speech was split: the text of each of `entries`, trimmed and with runs of whitespace
   * as one space (docs/usage/client.md#single-utterances). Empty: nothing was said.
   */
  utterances: string[];
  /** The texts of `entries` joined with a space, for assertions. Empty: nothing was said. */
  text: string;
  /**
   * Some of that speech was lost before the client received it, because the bridge restarted, the
   * speech was cleared or the buffer was full (raise `buffer.maxEntries`): `entries` is incomplete.
   */
  truncated: boolean;
}

/** The recorded speech: read it, follow it live, clear it. */
export interface SpeechTranscript {
  /** Recorded speech after the cursor (or `since`), oldest first. Doesn't move the cursor. */
  getSpeech(options?: GetSpeechOptions): Promise<SpeechEntry[]>;
  /** All speech after the cursor (or `since`), joined into one string. Doesn't move the cursor. */
  getText(options?: GetTextOptions): Promise<string>;
  /**
   * Clears the bridge's buffer (all sessions) and resets the cursor. For manual use. With
   * `session`, clears only that scope instead (the current session, or `'none'`): the session keeps
   * running and the cursor stays. Rejects with `BridgeHttpError` for an ended session
   * (`INVALID_REQUEST`) or `'current'` with none current (`NOT_FOUND`).
   */
  clear(options?: ClearOptions): Promise<void>;
  /**
   * Subscribes to the live feed (SSE): `listener` gets every new speech entry as the bridge
   * receives it, until the returned function is called. Reconnects by itself after a lost
   * connection, without losing or repeating entries. Does not move the cursor.
   */
  onSpeech(listener: (entry: SpeechEntry) => void, options?: OnSpeechOptions): () => void;
}

/** Waiting for speech, and recording what an action causes. */
export interface SpeechWaits {
  /**
   * Waits until a speech entry after the cursor (or `since`) matches, then moves the cursor to
   * it. Speech that arrived before the call is found too. Rejects with `SpeechTimeoutError`,
   * with `truncated` if speech it should have looked at is gone (a full buffer, a restart).
   */
  waitForOutput(match: SpeechMatch, options?: WaitOptions): Promise<SpeechEntry>;
  /**
   * Waits until the matches occur in this order (other entries may come in between), then moves
   * the cursor to the last match. Rejects with `SpeechTimeoutError` (`truncated` as for
   * `waitForOutput`).
   */
  waitForSequence(matches: readonly SpeechMatch[], options?: WaitOptions): Promise<SpeechEntry[]>;
  /**
   * Waits until no new speech has arrived for `quietFor` ms, counted from the call. With `since`
   * or `firstWithin`, first waits for speech, so an announcement that comes late isn't missed:
   * `silent` after it and the quiet, `no-speech` if none came within `firstWithin`. Any speech
   * counts as the first, also an earlier announcement than the one expected. Rejects with
   * `SpeechTimeoutError` if speech goes on until the timeout, and if it can't tell that nothing
   * was said: the timeout ended before `firstWithin`, speech after `since` was dropped from the
   * bridge's full buffer, or the bridge restarted. Doesn't move the cursor.
   */
  waitForSilence(options?: SilenceOptions): Promise<SilenceResult>;
  /**
   * Runs `fn` and returns the speech spoken while it ran and after it: it waits up to
   * `firstWithin` ms for the first speech, then until nothing was said for `quietFor` ms. Moves
   * the cursor to the end, also when nothing was said. Rejects with `SpeechTimeoutError` if speech goes on until `timeout`;
   * its `entries` are then everything recorded so far (`fn` has run). A `signal` doesn't stop `fn`:
   * aborted before it, `fn` doesn't run; aborted while it runs, the call rejects once it returned.
   */
  record<T>(fn: () => T | Promise<T>, options?: RecordOptions): Promise<Recording<T>>;
}

/** The sessions that keep one task's speech apart. */
export interface SpeechSessions {
  /**
   * Starts a session (docs/usage/speech-capture.md#sessions): it becomes current and the previous
   * one ends. Moves the cursor to the session's start, so the next reads and waits only see its
   * speech. `replaced` is the session of another client it ended, if any: a sign that two clients
   * share the screen reader.
   */
  startSession(name: string, options?: StartSessionOptions): Promise<StartedSession>;
  /**
   * Ends the current session. Speech after this belongs to no session. With `session`, ends it only
   * if it has that id, so another client's session keeps running: resolves `false` if it isn't
   * current and nothing was ended. Without `session` it resolves `true`, whether or not a session
   * was current.
   */
  endSession(options?: EndSessionOptions): Promise<boolean>;
  /**
   * Deletes an ended session and its speech from the bridge's buffer.
   * Rejects with `BridgeHttpError` (`INVALID_REQUEST`) for the current session and `NOT_FOUND` for
   * an id this bridge run never gave out. The cursor stays where it is.
   */
  deleteSession(id: number, options?: CallOptions): Promise<void>;
  /** The sessions still in the buffer plus the current one, newest first. */
  sessions(options?: CallOptions): Promise<SessionList>;
}

/** Markers: labelled places in the speech. */
export interface SpeechMarkers {
  /**
   * Inserts a marker. Its `seq` can be used as `since`. `level: 'error'` marks a failure: the
   * web UI shows it as an error and the session counts it (API 1.37: an older bridge rejects it).
   */
  mark(label: string, options?: MarkOptions): Promise<SpeechEntry>;
  /**
   * The newest marker with this label, so a step marked in another process can be read
   * from its `seq`. With `session`, only in that session (`'current'`: the current one); all
   * entries without it. `undefined` if there is none, also when it was dropped or cleared.
   */
  findMarker(label: string, options?: FindMarkerOptions): Promise<SpeechEntry | undefined>;
}

/** The client's read position. */
export interface SpeechCursorControl {
  /**
   * The cursor: the `seq` of the last entry consumed. Waits and recordings (`record`,
   * `recordKeys`, `recordClick`) only move it forward, so calls running at the same time can't
   * move it back (docs/usage/client.md#the-cursor).
   */
  cursor(): number;
  /**
   * Sets the cursor, for example to a marker's `seq`. Wins over waits and recordings that were
   * already running: they don't move it when they finish.
   */
  setCursor(seq: number): void;
}

/** Whether the bridge is there and ready. */
export interface BridgeHealth {
  /** Bridge health and versions. */
  status(options?: CallOptions): Promise<BridgeStatus>;
  /**
   * Waits until the bridge answers and is `ready`. Rejects with `BridgeNotReadyError` on timeout.
   * `ready` means startup finished, not that all works: a service may have `failed` or not be installed yet (see its
   * `state` and `lastError` in the answer).
   */
  waitForReady(options?: ReadyOptions): Promise<BridgeStatus>;
}

/**
 * The library's functions (docs/usage/client-api.md#library). The CLI and the Playwright fixture are
 * built on the same interface. It is made of smaller ones, one per concern, for code (and fakes in
 * your tests) that needs only a part.
 *
 * A wait reads the buffer once more before it reports a timeout or silence, and rejects with that
 * read's `BridgeUnreachableError` or `BridgeHttpError` if it fails
 * (docs/usage/client-api.md#before-a-wait-says-no).
 *
 * Times are in milliseconds, 0 or more, `Infinity` for no limit; `NaN` or a negative one rejects
 * with `RangeError` (docs/usage/client-api.md#times).
 *
 * A `timeout` is how long a wait waits for speech, not a limit on the whole call: a `signal`
 * gives up any call that talks to the bridge (docs/usage/client-api.md#cancelling).
 *
 * Every client keeps a **cursor**: the `seq` of the last entry it consumed, used as the default
 * `since` (docs/usage/client.md#the-cursor). The first call checks the bridge's API version and
 * rejects with `IncompatibleBridgeError` if the major version differs.
 */
export interface SpeechCapture
  extends
    SpeechTranscript,
    SpeechWaits,
    SpeechSessions,
    SpeechMarkers,
    SpeechCursorControl,
    BridgeHealth {}
