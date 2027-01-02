import { firstSeqOfRun, type MarkerLevel } from '@screenreader-speech-capture/shared/rules';
import { AppError, invalidField } from './errors.js';
import { markerLabel } from './label.js';
import { SeqQueue } from './seq-queue.js';
import {
  EMPTY_SESSION_STATS,
  sessionLabel,
  summarize,
  type NewSession,
  type Session,
  type SessionFilter,
  type SessionStats,
  type SessionSummary,
} from './session.js';
import type { BufferStats, SpeechPage } from './speech-page.js';
import type { SpeechEntry } from './speech-entry.js';
import type { SpeechListener } from './speech-event.js';

/** A line a capture source heard, as `record` stores it. */
export interface SpeechLine {
  readonly text: string;
  readonly voice: string | null;
  readonly connectionId: number;
  readonly source: Exclude<SpeechEntry['source'], 'api'>;
  readonly receivedAt: Date;
}

type SpeechDraft = Omit<SpeechEntry, 'seq' | 'sessionId' | 'receivedTick'>;

/** What starting a session did: the session it ended (if one was current), and the new one. */
export interface SessionStart {
  readonly ended: SessionSummary | null;
  readonly started: SessionSummary;
}

/**
 * The bridge's speech and sessions (docs/usage/speech-capture.md#buffer, #sessions). All their
 * rules are enforced here:
 *
 * - Every entry gets the next `seq` and the current session's id. `seq` keeps counting across
 *   clears. It starts at `firstSeqOfRun(runStartedAt)`, as do the session ids: the bridge passes its start time, so
 *   both rise across restarts and a run never gives out another run's number.
 * - The entries are capped at `maxEntries`: the oldest are dropped, and a read from before a
 *   dropped entry is `truncated` (for a session's reads, only if that session lost entries; once it
 *   isn't kept any more, also if only later sessions did, see `#droppedUpTo`). A read from a `seq`
 *   that isn't this run's (from an earlier run, or higher than any handed out) is `truncated` too.
 *   Either reads the run from its start.
 * - At most one session is current. The log keeps the current session and the ended ones with
 *   entries still in the buffer; an ended session is forgotten once its last entry is dropped or
 *   cleared, and `id`s are never given out twice.
 * - Every change is reported to `onEvent` once the log is in its new state, so callers can't
 *   forget to. Deleting a session reports nothing
 *   (docs/implementation/decisions.md#deleting-a-session-is-a-400-for-the-current-one-and-sends-no-event).
 *
 * Adding, dropping and the session statistics are O(1), reading after a `seq` is O(log n).
 */
export class SpeechLog {
  readonly #entries = new SeqQueue<SpeechEntry>();
  /** The same entries per session id (`null`: outside sessions), for session reads and stats. */
  readonly #bySession = new Map<number | null, SeqQueue<SpeechEntry>>();
  #maxEntries: number;
  /** The run's first `seq` and first session id. */
  readonly #runStart: number;
  #nextSeq: number;
  #lastSpeechAt: Date | null = null;
  #lastSpeechTick: number | null = null;
  /** Highest `seq` dropped because the buffer was full, since the last clear. */
  #droppedUpToSeq = 0;
  /** The same per kept session (`null`: entries outside sessions), for a session's `truncated`. */
  readonly #droppedBySession = new Map<number | null, number>();
  /**
   * The newest session forgotten because its last entry was dropped, and that entry's `seq`, since
   * the last clear. Sessions are forgotten in rising id order, so it covers all earlier ones too.
   */
  #forgotten: { readonly sessionId: number; readonly seq: number } | null = null;
  /** How many of each session's entries in the buffer are `error` markers; absent: none. */
  readonly #errorMarkers = new Map<number | null, number>();

  /** The current session and the ended ones with entries, oldest first. */
  readonly #sessions = new Map<number, Session>();
  #currentId: number | null = null;
  /** The newest session id given out, `runStart - 1` before the first session. */
  #lastSessionId: number;

  readonly #onEvent: SpeechListener;
  readonly #tick: () => number;

  /**
   * @param runStartedAt When the run started, in milliseconds: the first `seq` and session id come from it.
   * @param onEvent Gets every change (the composition root publishes it on `SpeechEvents`).
   * @param tick The monotonic time, for the entries' `receivedTick`.
   */
  constructor(
    maxEntries: number,
    runStartedAt: number,
    onEvent: SpeechListener,
    tick: () => number,
  ) {
    // Where the run's `seq` starts is a contract rule (`shared/rules`), applied here.
    const runStart = firstSeqOfRun(runStartedAt);
    this.#onEvent = onEvent;
    this.#tick = tick;
    this.#maxEntries = maxEntries;
    this.#runStart = runStart;
    this.#nextSeq = runStart;
    this.#lastSessionId = runStart - 1;
  }

  /**
   * The highest `seq` handed out so far (`runStart - 1` before the first entry). Unlike the
   * buffer's `lastSeq` it counts entries that were dropped or cleared, so it is never `null`.
   */
  get headSeq(): number {
    return this.#nextSeq - 1;
  }

  /**
   * Whether `since` is above every `seq` handed out: it is from a run whose clock was ahead, and
   * everything of this run is new to such a reader.
   */
  isAhead(since: number): boolean {
    return since > this.headSeq;
  }

  /**
   * When the newest speech entry was received (markers don't count), `null` before the
   * first. It stays when that entry is cleared or dropped: the screen reader did speak then.
   */
  get lastSpeechAt(): Date | null {
    return this.#lastSpeechAt;
  }

  /** The `receivedTick` of the same entry as `lastSpeechAt`. */
  get lastSpeechTick(): number | null {
    return this.#lastSpeechTick;
  }

  /** Stores a speech line as it came in the current session (if any), and returns it. */
  record(line: SpeechLine): SpeechEntry {
    const { text, voice, connectionId, source, receivedAt } = line;
    return this.#append({
      kind: 'speech',
      text,
      voice,
      connectionId,
      source,
      receivedAt,
      level: 'info',
    });
  }

  /**
   * Stores a marker in the current session (if any), and returns it. A marker comes from the API
   * and has no voice or connection. Its text is a label (`markerLabel`): trimmed, `invalid` if
   * empty or too long. An `error` marker reports a failure, and its session counts it.
   */
  addMarker(label: string, receivedAt: Date, level: MarkerLevel = 'info'): SpeechEntry {
    const text = markerLabel(label);
    return this.#append({
      kind: 'marker',
      text,
      source: 'api',
      voice: null,
      connectionId: null,
      receivedAt,
      level,
    });
  }

  #append(draft: SpeechDraft): SpeechEntry {
    const entry: SpeechEntry = {
      ...draft,
      seq: this.#nextSeq++,
      sessionId: this.#currentId,
      receivedTick: this.#tick(),
    };
    this.#entries.push(entry);
    let own = this.#bySession.get(entry.sessionId);
    if (!own) {
      own = new SeqQueue();
      this.#bySession.set(entry.sessionId, own);
    }
    own.push(entry);
    if (entry.level === 'error') this.#countError(entry.sessionId, 1);
    if (entry.kind === 'speech') {
      this.#lastSpeechAt = entry.receivedAt;
      this.#lastSpeechTick = entry.receivedTick;
    }
    this.#trim();
    this.#onEvent({ type: 'entry', entry });
    return entry;
  }

  /**
   * Entries with `seq > since`, oldest first, at most `limit` (all without it). With
   * `sessionId`, only that session's entries (`null`: the entries outside sessions), and
   * `truncated` only when some of them were dropped (see `#droppedUpTo`). A `since` of another run is `truncated` in
   * every scope; 0 reads from the start and is not. A `since` above `headSeq` reads from the start
   * (docs/implementation/decisions.md#seq-keeps-rising-across-restarts).
   */
  page(since: number, limit?: number, sessionId?: number | null): SpeechPage {
    const queue = sessionId === undefined ? this.#entries : this.#bySession.get(sessionId);
    // This run's positions are the one before its first entry up to the newest.
    const ahead = this.isAhead(since);
    const { items, hasMore } = queue?.after(ahead ? 0 : since, limit) ?? {
      items: [],
      hasMore: false,
    };
    const foreign = ahead || (since > 0 && since < this.#runStart - 1);
    return { entries: items, truncated: foreign || since < this.#droppedUpTo(sessionId), hasMore };
  }

  /**
   * The highest `seq` dropped from a read's scope, 0 if none was. For a session that isn't kept any
   * more it can be too high, never too low: nothing is remembered per forgotten session, so an
   * old one that was empty, cleared or deleted looks like one whose entries were dropped.
   */
  #droppedUpTo(sessionId: number | null | undefined): number {
    if (sessionId === undefined) return this.#droppedUpToSeq;
    const own = this.#droppedBySession.get(sessionId);
    if (own !== undefined) return own;
    if (sessionId === null || this.#sessions.has(sessionId)) return 0;
    return this.#forgotten && sessionId <= this.#forgotten.sessionId ? this.#forgotten.seq : 0;
  }

  /**
   * The newest marker whose text is `label`, of all entries or, with `sessionId`, of that
   * session (`null`: outside sessions). `null` if there is none (also when it was dropped).
   */
  latestMarker(label: string, sessionId?: number | null): SpeechEntry | null {
    const text = markerLabel(label);
    const queue = sessionId === undefined ? this.#entries : this.#bySession.get(sessionId);
    return queue?.findLast((entry) => entry.kind === 'marker' && entry.text === text) ?? null;
  }

  /**
   * Removes entries (and markers), and returns the scope it cleared (as `resolveFilter` gives it).
   * `seq` keeps counting, and the current session stays current.
   *
   * - Without a filter, or `active` with no session current: all entries and the ended sessions.
   * - `current`, `active` or the current session's id: that session's entries.
   * - `none`: the entries outside sessions.
   *
   * `not-found` for `current` with none current or an id never given out, `invalid` for an ended
   * session (delete it with `deleteSession` instead).
   */
  clear(filter?: SessionFilter): number | null | undefined {
    const scope = this.resolveFilter(filter);
    if (scope === undefined) {
      this.#clearAll();
      return undefined;
    }
    if (scope !== null && scope !== this.#currentId) {
      throw invalidField(
        'session',
        'only the current session can be cleared, delete this one instead',
      );
    }
    this.#entries.removeWhere((entry) => entry.sessionId === scope);
    this.#bySession.delete(scope);
    this.#droppedBySession.delete(scope);
    this.#errorMarkers.delete(scope);
    this.#onEvent({ type: 'clear', sessionId: scope });
    return scope;
  }

  #clearAll(): void {
    this.#entries.clear();
    this.#bySession.clear();
    this.#droppedUpToSeq = 0;
    this.#droppedBySession.clear();
    this.#forgotten = null;
    this.#errorMarkers.clear();
    for (const session of this.#sessions.values()) {
      if (session.endedAt !== null) this.#sessions.delete(session.id);
    }
    this.#onEvent({ type: 'clear' });
  }

  stats(): BufferStats {
    return {
      size: this.#entries.size,
      maxEntries: this.#maxEntries,
      firstSeq: this.#entries.first()?.seq ?? null,
      lastSeq: this.#entries.last()?.seq ?? null,
      headSeq: this.headSeq,
    };
  }

  /**
   * Ends the current session, if any, and starts a new current one. Its `name`, `run` and `client`
   * are labels (`sessionLabel`): trimmed, `invalid` if empty or too long. With `replace: false`, a
   * current session is left alone: throws `session-running`, and nothing is started.
   */
  startSession(session: NewSession, { replace = true } = {}): SessionStart {
    const name = sessionLabel('name', session.name);
    const run = session.run === null ? null : sessionLabel('run', session.run);
    const client = session.client === null ? null : sessionLabel('client', session.client);
    if (!replace && this.#currentId !== null) {
      throw new AppError(
        'session-running',
        `Session ${this.#currentId} was already running, so no session was started`,
        { session: this.#currentId },
      );
    }
    const ended = this.#endSilently(session.startedAt);
    const started: Session = {
      ...session,
      name,
      run,
      client,
      id: ++this.#lastSessionId,
      endedAt: null,
      startSeq: this.headSeq,
    };
    this.#sessions.set(started.id, started);
    this.#currentId = started.id;
    const summary = summarize(started, EMPTY_SESSION_STATS);
    if (ended) this.#onEvent({ type: 'session', session: ended });
    this.#onEvent({ type: 'session', session: summary });
    return { ended, started: summary };
  }

  /**
   * Ends the current session and returns it, `null` if none was current. With `id`, ends it only if
   * that session is current, and otherwise returns `null`. Throws `not-found` for an id this run
   * never gave out.
   */
  endSession(endedAt: Date, id?: number): SessionSummary | null {
    const ended = this.#endSilently(endedAt, id);
    if (ended) this.#onEvent({ type: 'session', session: ended });
    return ended;
  }

  /** For a change that isn't complete yet: the caller reports the ended session. */
  #endSilently(endedAt: Date, id?: number): SessionSummary | null {
    if (id !== undefined) this.#requireIssued(id);
    const current = this.currentSession();
    if (!current || (id !== undefined && current.id !== id)) return null;
    const ended: Session = { ...current, endedAt };
    this.#currentId = null;
    const stats = this.#statsOf(ended.id);
    if (stats.entries > 0) this.#sessions.set(ended.id, ended);
    else this.#sessions.delete(ended.id);
    return summarize(ended, stats);
  }

  /**
   * Removes an ended session and its entries from the buffer. `invalid` for the current
   * session (end it first), `not-found` for an id never given out. Deleting an ended session that
   * is already forgotten (all its entries were dropped) is not an error: there is nothing to do.
   */
  deleteSession(id: number): void {
    if (!Number.isSafeInteger(id) || id < 1) {
      throw invalidField('session', 'must be a session id');
    }
    this.#requireIssued(id);
    if (id === this.#currentId) {
      throw invalidField('session', 'the current session cannot be deleted, end it first');
    }
    this.#entries.removeWhere((entry) => entry.sessionId === id);
    this.#bySession.delete(id);
    this.#droppedBySession.delete(id);
    this.#errorMarkers.delete(id);
    this.#sessions.delete(id);
  }

  currentSession(): Session | null {
    return this.#currentId === null ? null : (this.#sessions.get(this.#currentId) ?? null);
  }

  /** How many entries in the buffer were recorded outside any session. */
  outsideEntries(): number {
    return this.#bySession.get(null)?.size ?? 0;
  }

  /** The current session and the ended ones with entries in the buffer, newest first. */
  sessions(): SessionSummary[] {
    return [...this.#sessions.values()]
      .reverse()
      .map((session) => summarize(session, this.#statsOf(session.id)));
  }

  /**
   * The scope a read is limited to: a session id, `null` for the entries outside sessions (`none`),
   * or `undefined` for everything (no filter). `current` and `active` become the current session's
   * id now. When none is current, `active` means everything and `current` throws `not-found`. An id
   * this run never gave out throws `not-found` too. An ended session whose entries were all dropped
   * is accepted: it just has no entries.
   */
  resolveFilter(filter: SessionFilter | undefined): number | null | undefined {
    if (filter === undefined) return undefined;
    if (filter === 'none') return null;
    if (filter === 'active') return this.#currentId ?? undefined;
    if (filter === 'current') {
      if (this.#currentId === null) {
        throw new AppError('not-found', 'No session is current', { session: filter });
      }
      return this.#currentId;
    }
    if (!Number.isSafeInteger(filter) || filter < 1) {
      throw invalidField('session', 'must be a session id, current, active or none');
    }
    this.#requireIssued(filter);
    return filter;
  }

  /** `not-found` unless this run gave out the session id. */
  #requireIssued(id: number): void {
    if (id < this.#runStart || id > this.#lastSessionId) {
      throw new AppError('not-found', `Session ${id} does not exist`, { session: id });
    }
  }

  #statsOf(sessionId: number): SessionStats {
    const queue = this.#bySession.get(sessionId);
    if (!queue) return EMPTY_SESSION_STATS;
    return {
      firstSeq: queue.first()!.seq,
      lastSeq: queue.last()!.seq,
      entries: queue.size,
      errorMarkers: this.#errorMarkers.get(sessionId) ?? 0,
    };
  }

  #countError(sessionId: number | null, change: 1 | -1): void {
    const count = (this.#errorMarkers.get(sessionId) ?? 0) + change;
    if (count > 0) this.#errorMarkers.set(sessionId, count);
    else this.#errorMarkers.delete(sessionId);
  }

  #trim(): void {
    while (this.#entries.size > this.#maxEntries) {
      const { seq, sessionId, level } = this.#entries.shift()!;
      this.#droppedUpToSeq = seq;
      if (level === 'error') this.#countError(sessionId, -1);
      this.#droppedBySession.set(sessionId, seq);
      const own = this.#bySession.get(sessionId)!;
      own.shift();
      if (own.size > 0) continue;
      this.#bySession.delete(sessionId);
      // An ended session without entries is forgotten (its id stays taken).
      const session = sessionId === null ? undefined : this.#sessions.get(sessionId);
      if (session && session.endedAt !== null) {
        this.#sessions.delete(session.id);
        this.#droppedBySession.delete(session.id);
        this.#forgotten = { sessionId: session.id, seq };
      }
    }
  }
}
