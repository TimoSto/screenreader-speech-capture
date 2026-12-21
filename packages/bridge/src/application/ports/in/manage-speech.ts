import type { MarkerLevel } from '@screenreader-speech-capture/shared/rules';
import type { SessionFilter } from '../../../domain/session.js';
import type { SpeechPage } from '../../../domain/speech-page.js';
import type { SpeechEntry } from '../../../domain/speech-entry.js';
import type { SpeechEvent } from '../../../domain/speech-event.js';

export interface ListOptions {
  /** Only entries with `seq > since`. Default `0`. Above every `seq` handed out: from the start. */
  since?: number | undefined;
  /** At most this many entries. Default and maximum: `API_LIMITS.list`. */
  limit?: number | undefined;
  /**
   * Only this session's entries (`none`: only entries outside sessions). `current` is resolved when
   * the call is made.
   */
  session?: SessionFilter | undefined;
}

/**
 * What a watcher gets: the speech events, plus `truncated` before a replay when entries after
 * `since` were already dropped because the buffer was full (or `since` is from another run), and
 * `position` first when there is no `since`: the `seq` of the newest entry
 * recorded so far, from where a reconnect can pick up. Every entry that follows has a higher `seq`.
 */
export type WatchEvent = SpeechEvent | { type: 'truncated' } | { type: 'position'; seq: number };

export type WatchListener = (event: WatchEvent) => void;

export interface WatchOptions {
  /**
   * Only the `entry` events of this session (`none`: only entries outside sessions). `session`
   * events always come, and so do `clear` events unless they only cleared another scope. `current`
   * is resolved when the watch starts.
   */
  session?: SessionFilter | undefined;
  /**
   * Called after each replayed entry. A promise pauses the replay until it resolves, so a long
   * replay can follow the reader's speed (the SSE stream). The service also lets other work run
   * now and then, whatever the reader does.
   */
  pace?: (() => Promise<void> | undefined) | undefined;
  /**
   * A listener that throws ends the watch: going on would leave a gap. The error lands here, at
   * most once, from the replay and from live events; while `watch` hasn't returned yet, `watch`
   * throws it instead. Without `onError`, the watch ends without its owner being told.
   */
  onError?: ((error: unknown) => void) | undefined;
}

/** The speech buffer's use cases as the HTTP API uses them: read, watch, clear and mark. */
export interface ManageSpeech {
  /**
   * Throws `invalid` for a `since` or `limit` out of range, and `not-found`
   * for a session that never existed or `current` when none is current.
   */
  list(options?: ListOptions): SpeechPage;
  /**
   * Calls `listener` with every new entry and clear, until the returned function is called.
   * With `since`, it first gets the buffered entries with `seq > since` (an SSE reconnect with
   * `Last-Event-ID`), with nothing missed or repeated in between. If some of them were already
   * dropped, or `since` is from another run, a `truncated` event comes first. With a `since`
   * above every `seq` the bridge has handed out (after the clock went back), the whole buffer
   * follows it. Without `since`, the first event is `position`. Throws `not-found` for an
   * unknown session, before calling `listener`.
   *
   * The replay may go on after `watch` returns, with or without `pace`: a long one pauses to let
   * other work run. It reads the buffer until it has caught up, then follows the new events, still
   * with nothing missed or repeated. `clear` and `session` events that happen meanwhile come between
   * the replayed entries, and a `truncated` event comes again if entries were dropped while the
   * replay was paused.
   */
  watch(since: number | null, listener: WatchListener, options?: WatchOptions): () => void;
  /**
   * Without `session`, wipes the buffer and the ended sessions. With `current`, the current
   * session's id or `none`, drops only the entries and markers of that scope; a current session
   * stays current. `active` means `current`, or everything when no session is current. Throws
   * `invalid` for an ended session, and `not-found` for `current` when none is current or
   * for an id this run never gave out. Publishes a `clear` event (with `sessionId` for a scope).
   * `seq` keeps counting.
   */
  clear(session?: SessionFilter): void;
  /**
   * Inserts a marker, `info` unless `level` says otherwise (`error`: it reports a failure). `invalid`
   * for an empty or too long label.
   */
  addMarker(label: string, level?: MarkerLevel): SpeechEntry;
  /**
   * The newest marker whose text is `label` (trimmed), in the scope of `session` (all entries
   * without it), `null` if there is none. Throws like `addMarker` for a bad label, and
   * `not-found` like `list` for the session.
   */
  latestMarker(label: string, session?: SessionFilter): SpeechEntry | null;
}
