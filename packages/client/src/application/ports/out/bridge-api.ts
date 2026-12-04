import type { CallOptions } from '../../../domain/call-options.js';
import type { BridgeStatus } from '../../../domain/bridge-status.js';
import type { SpeechFeedEvent } from '../../../domain/feed-event.js';
import type { SessionList, SessionRef, StartedSession } from '../../../domain/session.js';
import type {
  ExpectedTarget,
  FocusedWindow,
  BrowserTarget,
  InputResult,
  MouseButton,
  ScreenPoint,
} from '../../../domain/native-input.js';
import type { SpeechEntry } from '../../../domain/speech-entry.js';

/** One page of `GET /api/v1/speech`. */
export interface SpeechPage {
  entries: SpeechEntry[];
  /** Entries after `since` are missing: a full buffer, or `since` is from another run. */
  truncated: boolean;
  /** More entries follow: ask again with the last entry's `seq` as `since`. */
  hasMore: boolean;
}

/** How the bridge records the speech an input causes (the `capture` of an input request). */
export interface CaptureRequest {
  quietForMs?: number | undefined;
  firstWithinMs?: number | undefined;
  timeoutMs?: number | undefined;
  settleMs?: number | undefined;
}

/** The answer of an input request with `capture` (API 1.19). */
export interface InputCapture extends InputResult {
  status: 'silent' | 'no-speech' | 'timeout';
  /** The newest `seq` right before the input. */
  startSeq: number;
  /** The speech after `startSeq` (no markers), oldest first: the first ones if `omitted`. */
  entries: SpeechEntry[];
  /** Later speech entries the bridge left out. */
  omitted: number;
  /** Entries after `startSeq` were dropped because the bridge's buffer was full. */
  truncated: boolean;
}

export interface SpeechFeedOptions {
  /** Replay the buffered entries with `seq > after` first. `null`: only new entries. */
  after: number | null;
  /** Only this session's entries (an `id`: `'current'` is resolved by the caller). */
  session?: number | undefined;
  /** Ends the feed. */
  signal: AbortSignal;
  /** The connection to the bridge was lost; the feed goes on once there is one again. */
  onRetry?: ((error: Error) => void) | undefined;
}

/** A click to send. */
export type ClickInput = ScreenPoint & {
  button?: MouseButton | undefined;
  /** As `KeyPress.mark`. */
  mark?: boolean | undefined;
};

/** Keys to send. */
export interface KeyPress {
  keys: string | readonly string[];
  delayMs?: number | undefined;
  /**
   * `expectedTarget` (API 1.32). An older bridge must not get the keys: the call rejects with
   * `BridgeHttpError` `WRONG_WINDOW` before anything is sent.
   */
  expectedTarget?: ExpectedTarget | undefined;
  /** `mark` (API 1.34). A bridge before it adds no marker, so `false` isn't sent to it. */
  mark?: boolean | undefined;
}

/**
 * The bridge's HTTP API (driven port). Rejects with `BridgeUnreachableError` or
 * `BridgeHttpError` (domain/errors.ts). A `call.signal` that aborts ends the requests of the call,
 * which rejects with the signal's reason.
 */
export interface BridgeApi {
  status(call?: CallOptions): Promise<BridgeStatus>;
  /** Entries and markers with `seq > since`, oldest first; with `session`, only its entries. */
  listSpeech(
    query: { since: number; limit?: number; session?: SessionRef },
    call?: CallOptions,
  ): Promise<SpeechPage>;
  /**
   * `DELETE /api/v1/speech`: wipes everything. With `session` (API 1.17), only the entries and
   * markers of the current session (its id or `current`) or of `none`; the session keeps running.
   */
  clear(session?: SessionRef | 'none', call?: CallOptions): Promise<void>;
  mark(label: string, call?: CallOptions): Promise<SpeechEntry>;
  /**
   * `GET /api/v1/markers/latest` (API 1.20): the newest marker with this label, in `session`'s
   * scope (all entries without it), `null` if there is none.
   */
  latestMarker(
    label: string,
    session?: SessionRef,
    call?: CallOptions,
  ): Promise<SpeechEntry | null>;
  /** `POST /api/v1/sessions` (API 1.3): the new session is current, the previous one ends. */
  startSession(
    request: { name: string; run?: string | undefined },
    call?: CallOptions,
  ): Promise<StartedSession>;
  /**
   * `POST /api/v1/sessions/end` (API 1.3). Without `session`: ends the current session, `true`.
   * With it: ends only that session, `false` if it isn't current, also for an id this bridge run
   * never gave out. Holds for a bridge that can't check the id itself (before API 1.27) too,
   * except that a session started in that instant may be ended there.
   */
  endSession(session?: number, call?: CallOptions): Promise<boolean>;
  /** Deletes an ended session and its speech (API 1.16). */
  deleteSession(id: number, call?: CallOptions): Promise<void>;
  /** `GET /api/v1/sessions` (API 1.3). */
  listSessions(call?: CallOptions): Promise<SessionList>;
  /** `POST /api/v1/input/click` (API 1.14): a native click. */
  click(request: ClickInput, call?: CallOptions): Promise<InputResult>;
  /** `POST /api/v1/input/keys` (API 1.14). */
  pressKeys(request: KeyPress, call?: CallOptions): Promise<InputResult>;
  /**
   * `POST /api/v1/input/focus` (API 1.21): brings a window of a browser the bridge started to the
   * front; with `title`, one whose title contains it.
   */
  focusWindow(
    request: { target: BrowserTarget; title?: string | undefined },
    call?: CallOptions,
  ): Promise<FocusedWindow>;
  /** `POST /api/v1/input/click` with `capture` (API 1.19): the click and the speech it caused. */
  captureClick(
    request: ClickInput & { capture: CaptureRequest },
    call?: CallOptions,
  ): Promise<InputCapture>;
  /** `POST /api/v1/input/keys` with `capture` (API 1.19): the keys and the speech they caused. */
  captureKeys(
    request: KeyPress & { capture: CaptureRequest },
    call?: CallOptions,
  ): Promise<InputCapture>;
  /**
   * The live feed: entries, clears and sessions as they happen, over as many connections as it
   * takes. No entry is lost or repeated while the bridge runs. `truncated` comes first when some
   * of what was asked for is gone: dropped from the bridge's buffer, from before a restart (it
   * goes on into the new run, `seq` keeps rising), or an `after` above every `seq` handed out
   * (everything buffered is replayed then). It ends only when `signal` aborts, and throws only
   * what trying again can't fix: an incompatible bridge, an invalid bridge URL, a refused request
   * or an answer that doesn't match the contract.
   */
  speechFeed(options: SpeechFeedOptions): AsyncIterable<SpeechFeedEvent>;
}
