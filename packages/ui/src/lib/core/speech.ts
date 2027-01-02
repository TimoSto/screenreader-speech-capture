import type { SessionDto, SpeechEntryDto } from '@screenreader-speech-capture/shared';
import type { SessionScope } from './sessions.js';

/** The table keeps this many rows; the oldest go first (the bridge's own buffer is capped too). */
export const MAX_ROWS = 5000;

/**
 * `connecting`/`live`/`reconnecting`: a stream. `ended`: an ended session was read in full and
 * nothing more will arrive. `failed`: it could not be read.
 */
export type FeedState = 'connecting' | 'live' | 'reconnecting' | 'ended' | 'failed';

export type SpeechFeedHandlers = {
  /**
   * Entries that arrived together, oldest first: the pages of an ended session, or what a stream
   * brought within a moment.
   */
  onEntries(entries: readonly SpeechEntryDto[]): void;
  /** The bridge wiped its buffer. */
  onClear(): void;
  /**
   * The bridge no longer has entries the log would have shown next: dropped from a full buffer,
   * or cleared or from an earlier run while the connection was down.
   */
  onTruncated(): void;
  onState(state: FeedState): void;
};

/** The speech of one scope (the adapter streams a live one and reads an ended one once). */
export interface SpeechFeed {
  /**
   * Starts the feed; the returned function stops it. A `live` scope (the current session, or the
   * speech outside any session) replays what is in the buffer and then follows; an ended session
   * only has what is in the buffer. Either starts after the entry `since` (0: from the start).
   */
  open(
    scope: SessionScope,
    live: boolean,
    handlers: SpeechFeedHandlers,
    since?: number,
  ): () => void;
}

/** The changes the log makes through the BFF. */
export interface SpeechApi {
  /** Inserts a marker; the entry reaches the table through the feed. */
  addMarker(label: string): Promise<void>;
  /**
   * Clears the speech of `scope` (the current session or the speech outside sessions); the session
   * keeps running and the table empties through the feed. Rejects with the bridge's message.
   */
  clear(scope: SessionScope): Promise<void>;
  /**
   * Wipes all speech and all ended sessions; the current session keeps running, empty. The table
   * empties through the feed. Rejects with the bridge's message.
   */
  clearAll(): Promise<void>;
}

/**
 * Whether a marker added now shows up in `scope`. The bridge files a marker under the current
 * session, or outside any session when none is current: it has no way to name another scope.
 */
export function canAddMarker(scope: SessionScope, currentId: number | null): boolean {
  return currentId === null ? scope === 'none' : scope === currentId;
}

/**
 * Whether the log can clear `scope`: the current session or the speech outside sessions, the scopes
 * that can still receive speech. An ended session can only be deleted.
 */
export function canClearSpeech(scope: SessionScope, currentId: number | null): boolean {
  return isLiveScope(scope, currentId);
}

/** Whether the log can delete `scope`: an ended session, never the current one or the outside log. */
export function canDeleteSession(scope: SessionScope, currentId: number | null): boolean {
  return scope !== 'none' && scope !== currentId;
}

/** Whether new speech can still arrive in `scope`. */
export function isLiveScope(scope: SessionScope, currentId: number | null): boolean {
  return scope === 'none' || scope === currentId;
}

/**
 * Whether the log offers to be paused: while rows can still arrive. Also in a session that ended
 * while it was shown, until its last entries have been read.
 */
export function canPauseLog(
  scope: SessionScope,
  currentId: number | null,
  connection: FeedState,
): boolean {
  return isLiveScope(scope, currentId) || connection === 'live' || connection === 'reconnecting';
}

/** How the log stands for a screen reader on the bridge's own machine. */
export type LocalLogState = 'hidden' | 'paused' | 'ended';

/**
 * Read by a screen reader on the bridge's own machine, a log that grows never ends: what is read
 * becomes new rows. So it is hidden there, unless its rows are fixed: `paused`, or of an `ended`
 * session that was read in full.
 */
export function localLogState(connection: FeedState, paused: boolean): LocalLogState {
  if (paused) return 'paused';
  return connection === 'ended' ? 'ended' : 'hidden';
}

/** A marker that reports a failure (a failed test). A bridge before API 1.37 has none. */
export function isErrorMarker(entry: Pick<SpeechEntryDto, 'kind' | 'level'>): boolean {
  return entry.kind === 'marker' && entry.level === 'error';
}

/** A marker's first line, and the lines below it (`''` when it has only one). */
export function markerParts(text: string): { headline: string; details: string } {
  const [headline = '', ...rest] = text.split(/\r\n?|\n/);
  return { headline, details: rest.join('\n') };
}

/** `14:03:07.042` in the browser's time zone. */
export function formatReceivedTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const two = (value: number) => String(value).padStart(2, '0');
  const millis = String(date.getMilliseconds()).padStart(3, '0');
  return `${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}.${millis}`;
}

/** `Checkout flow #3`, or what the log shows when no session is selected. */
export function logHeading(scope: SessionScope, sessions: readonly SessionDto[]): string {
  if (scope === 'none') return 'Records outside sessions';
  const session = sessions.find((candidate) => candidate.id === scope);
  return session === undefined ? `#${scope}` : `${session.name} #${session.id}`;
}
