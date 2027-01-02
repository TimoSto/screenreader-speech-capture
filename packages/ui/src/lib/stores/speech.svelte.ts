import {
  MAX_ROWS,
  type FeedState,
  type SpeechApi,
  type SpeechFeed,
  type SpeechFeedHandlers,
} from '#lib/core/speech.js';
import type { SessionScope } from '#lib/core/sessions.js';
import type { SpeechEntryDto } from '@screenreader-speech-capture/shared';

/** What the table shows. */
type Rows = {
  readonly entries: readonly SpeechEntryDto[];
  readonly gaps: readonly number[];
  readonly gapPending: boolean;
  readonly olderHidden: boolean;
};

/** The speech of one scope: streamed from `open` until the returned function is called. */
export function createSpeechStore(feed: SpeechFeed, api: SpeechApi) {
  let entries = $state.raw<SpeechEntryDto[]>([]);
  /** `seq`s of the rows that follow a gap: entries the bridge no longer had (`truncated`). */
  let gaps = $state.raw<readonly number[]>([]);
  /** A gap that came before the next entry; the row it precedes has not arrived yet. */
  let gapPending = $state(false);
  /** Older rows were dropped to keep the newest `MAX_ROWS`. */
  let olderHidden = $state(false);
  let connection = $state<FeedState>('connecting');
  /** The rows as they were when the log was paused; the feed goes on behind them. */
  let frozen = $state.raw<Rows | null>(null);
  /** Entries that arrived since the pause. */
  let newer = $state(0);
  let close: (() => void) | null = null;
  let shown: SessionScope | null = null;
  /** The shown scope was opened as a live one, and has not been finished. */
  let following = false;

  function stop(): void {
    close?.();
    close = null;
  }

  /** Adds entries newer than the last one shown (a replay after a reconnect repeats some). */
  function append(added: readonly SpeechEntryDto[]): void {
    let lastSeq = entries.at(-1)?.seq ?? 0;
    const fresh: SpeechEntryDto[] = [];
    for (const entry of added) {
      if (entry.seq <= lastSeq) continue;
      fresh.push(entry);
      lastSeq = entry.seq;
    }
    if (fresh.length === 0) return;
    if (frozen !== null) newer += fresh.length;
    if (gapPending) {
      gaps = [...gaps, fresh[0].seq];
      gapPending = false;
    }
    const next = [...entries, ...fresh];
    if (next.length > MAX_ROWS) olderHidden = true;
    entries = next.length > MAX_ROWS ? next.slice(next.length - MAX_ROWS) : next;
  }

  function resume(): void {
    frozen = null;
    newer = 0;
  }

  /** Also ends a pause: its rows are of another scope, or cleared. */
  function empty(): void {
    resume();
    entries = [];
    gaps = [];
    gapPending = false;
    olderHidden = false;
  }

  const handlers: SpeechFeedHandlers = {
    onEntries: append,
    onClear: empty,
    // Also before the first row: the scope's first entries left the buffer.
    onTruncated() {
      gapPending = true;
    },
    onState(state) {
      connection = state;
    },
  };

  function open(scope: SessionScope, live: boolean): () => void {
    stop();
    shown = scope;
    following = live;
    empty();
    connection = 'connecting';
    close = feed.open(scope, live, handlers);
    return stop;
  }

  function finish(): void {
    if (shown === null || !following) return;
    following = false;
    stop();
    // From the last row: entries the stream had not passed on yet are read again.
    close = feed.open(
      shown,
      false,
      {
        ...handlers,
        onState(state) {
          // The rows stay, so the log doesn't go back to loading.
          if (state !== 'connecting') connection = state;
        },
      },
      entries.at(-1)?.seq ?? 0,
    );
  }

  return {
    get entries() {
      return frozen?.entries ?? entries;
    },
    get gaps() {
      return frozen?.gaps ?? gaps;
    },
    get gapPending() {
      return frozen?.gapPending ?? gapPending;
    },
    get olderHidden() {
      return frozen?.olderHidden ?? olderHidden;
    },
    get connection() {
      return connection;
    },
    get paused() {
      return frozen !== null;
    },
    /** Entries that arrived since the pause; they show when it ends. */
    get newer() {
      return newer;
    },

    /** Keeps the rows as they are until `resume`, another scope, or a clear. */
    pause(): void {
      frozen ??= { entries, gaps, gapPending, olderHidden };
    },
    resume,

    /**
     * Shows the speech of `scope`, replacing what was shown. A live scope replays the buffer and
     * follows; an ended session is read once. After a reconnect the stream resumes where it left
     * off, and an entry seen twice is dropped. Returns the function that stops the stream.
     */
    open,

    /**
     * The shown scope's session has ended: reads what it got after the last row, then the log is
     * `ended`. The rows and a pause stay. Does nothing for a scope that was opened as an ended one.
     */
    finish,

    /**
     * Opens the shown scope again, after it could not be loaded. `live` is asked anew: its session
     * may have ended since.
     */
    retry(live: boolean): void {
      if (shown !== null) open(shown, live);
    },

    /** Rejects with the reason; the table empties through the feed (the bridge's `clear` event). */
    clear(scope: SessionScope): Promise<void> {
      return api.clear(scope);
    },

    /** Rejects with the reason; the table empties through the feed (the bridge's `clear` event). */
    clearAll(): Promise<void> {
      return api.clearAll();
    },

    /** Rejects with the reason; the new entry arrives through the feed, so nothing is added here. */
    addMarker(label: string): Promise<void> {
      return api.addMarker(label);
    },
  };
}
