import type { MarkerLevel } from '@screenreader-speech-capture/shared/rules';
import type { CallOptions } from '../../../domain/call-options.js';
import type { BridgeStatus } from '../../../domain/bridge-status.js';
import type { Session, SessionList, SessionRef, StartedSession } from '../../../domain/session.js';
import type {
  ExpectedTarget,
  FocusedWindow,
  BrowserTarget,
  InputResult,
  MouseButton,
  ScreenPoint,
} from '../../../domain/native-input.js';
import type { SpeechEntry } from '../../../domain/speech-entry.js';

/** One batch of `readSpeech`: the entries after the previous batch, oldest first. */
export interface SpeechBatch {
  entries: SpeechEntry[];
  /** Entries before these are missing: a full buffer, or `since` is from another run. */
  truncated: boolean;
}

/**
 * One event of the live feed: a new entry, a clear, a session that started or ended, or
 * `truncated` before a replay when some missed entries are gone: dropped from the bridge's buffer,
 * or from before a restart.
 */
export type SpeechFeedEvent =
  | { type: 'entry'; entry: SpeechEntry }
  | { type: 'clear' }
  | { type: 'session'; session: Session }
  | { type: 'truncated' };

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

export type ClickInput = ScreenPoint & {
  button?: MouseButton | undefined;
  /** As `KeyPress.mark`. */
  mark?: boolean | undefined;
};

export interface KeyPress {
  keys: string | readonly string[];
  delayMs?: number | undefined;
  /**
   * Each chord is only sent while a window of this browser is in front, checked right before it.
   * At the first one where it isn't, or where the bridge can't tell, the call rejects with
   * `BridgeHttpError` `WRONG_WINDOW` and sends no more. The chords before it stay sent:
   * `details.sentChords` of `details.totalChords`.
   */
  expectedTarget?: ExpectedTarget | undefined;
  /** `false`: the bridge puts no marker into the speech log for the input. */
  mark?: boolean | undefined;
}

/** How the bridge records the speech an input causes. */
export interface CaptureRequest {
  quietForMs?: number | undefined;
  firstWithinMs?: number | undefined;
  timeoutMs?: number | undefined;
  settleMs?: number | undefined;
}

/** What `captureClick` and `captureKeys` answer: the input's result and the speech it caused. */
export interface InputCapture extends InputResult {
  status: 'silent' | 'no-speech' | 'timeout';
  /** The newest `seq` right before the input. */
  startSeq: number;
  /** The speech after `startSeq` (no markers), oldest first: the first ones if `omitted`. */
  entries: SpeechEntry[];
  /** Later speech entries the bridge left out. */
  omitted: number;
  /** Entries after `startSeq` were dropped from the full buffer. Only bridges before API 1.45. */
  truncated: boolean;
}

/**
 * The bridge's HTTP API (driven port). Rejects with `BridgeUnreachableError` or
 * `BridgeHttpError` (domain/errors.ts). A `call.signal` that aborts ends the requests of the call,
 * which rejects with the signal's reason.
 */
export interface BridgeApi {
  status(call?: CallOptions): Promise<BridgeStatus>;
  /**
   * The id of the current session. Rejects with the `not-found` a read of `session: 'current'`
   * gets when there is none.
   */
  currentSessionId(call?: CallOptions): Promise<number>;
  /**
   * Entries and markers with `seq > since`, oldest first, in batches; with `session`, only its
   * entries. Each batch is read when the caller asks for it, so it stops reading by leaving the
   * loop. `batchSize` (an integer >= 1) caps a batch; the bridge may send fewer. A `since` above
   * every `seq` handed out reads from the start.
   */
  readSpeech(
    query: { since: number; session?: SessionRef | undefined; batchSize?: number | undefined },
    call?: CallOptions,
  ): AsyncIterable<SpeechBatch>;
  /**
   * Wipes everything. With `session`, only the entries and markers of the current session (its
   * id or `current`) or of `none`; the session keeps running.
   */
  clear(session?: SessionRef | 'none', call?: CallOptions): Promise<void>;
  /** Puts a marker with `label` and `level` into the speech log and returns it. */
  mark(label: string, level: MarkerLevel, call?: CallOptions): Promise<SpeechEntry>;
  /**
   * The newest marker with this label, in `session`'s scope (all entries without it), `null` if
   * there is none.
   */
  latestMarker(
    label: string,
    session?: SessionRef,
    call?: CallOptions,
  ): Promise<SpeechEntry | null>;
  /** Starts a session: the new session is current, the previous one ends. */
  startSession(
    request: { name: string; run?: string | undefined },
    call?: CallOptions,
  ): Promise<StartedSession>;
  /**
   * Without `session`: ends the current session, `true`.
   * With it: ends only that session, `false` if it isn't current, also for an id this bridge run
   * never gave out.
   */
  endSession(session?: number, call?: CallOptions): Promise<boolean>;
  /** Deletes an ended session and its speech. */
  deleteSession(id: number, call?: CallOptions): Promise<void>;
  /** The sessions still in the buffer plus the current one. */
  listSessions(call?: CallOptions): Promise<SessionList>;
  /** A native click. */
  click(request: ClickInput, call?: CallOptions): Promise<InputResult>;
  /** Native key presses. */
  pressKeys(request: KeyPress, call?: CallOptions): Promise<InputResult>;
  /**
   * Brings a window of a browser the bridge started to the front; with `title`, one whose title
   * contains it.
   */
  focusWindow(
    request: { target: BrowserTarget; title?: string | undefined },
    call?: CallOptions,
  ): Promise<FocusedWindow>;
  /** A native click, and the speech it caused. */
  captureClick(
    request: ClickInput & { capture: CaptureRequest },
    call?: CallOptions,
  ): Promise<InputCapture>;
  /** Native key presses, and the speech they caused. */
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
