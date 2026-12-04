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
import type { BufferStats, SpeechPage } from './speech-buffer.js';
import type { SpeechEntry } from './speech-entry.js';
import type { SpeechListener } from './speech-event.js';

/** A speech entry before the log has given it a `seq` and a `sessionId`. */
export type SpeechDraft = Omit<SpeechEntry, 'seq' | 'sessionId'>;

/** What starting a session did: the session it ended (if one was current), and the new one. */
export interface SessionStart {
  readonly ended: SessionSummary | null;
  readonly started: SessionSummary;
}

/**
 * The bridge's speech and sessions (docs/usage/speech-capture.md#buffer, #sessions), the one owner
 * of their rules:
 *
 * - Every entry gets the next `seq` and the current session's id. `seq` keeps counting across
 *   clears. It starts at `runStart`, as do the session ids: the bridge passes its start time, so
 *   both rise across restarts and a run never gives out another run's number.
 * - The entries are capped at `maxEntries`: the oldest are dropped, and reading from before a
 *   dropped one is `truncated` (per session for a session's reads). So is a read from a `seq`
 *   that isn't this run's: from an earlier one, or ahead of everything handed out.
 * - At most one session is current. The log keeps the current session and the ended ones with
 *   entries still in the buffer; an ended session is forgotten once its last entry is dropped or
 *   cleared, and `id`s are never given out twice.
 * - Every change is reported to `onEvent`, once the log is in its new state, so no caller can
 *   forget it. Deleting a session reports nothing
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
  /** Highest `seq` dropped because the buffer was full, since the last clear. */
  #droppedUpToSeq = 0;
  /** The same per session id (`null`: entries outside sessions), for a session's `truncated`. */
  readonly #droppedBySession = new Map<number | null, number>();

  /** The current session and the ended ones with entries, oldest first. */
  readonly #sessions = new Map<number, Session>();
  #currentId: number | null = null;
  /** The newest session id given out, `runStart - 1` before the first session. */
  #lastSessionId: number;

  readonly #onEvent: SpeechListener;

  /** @param onEvent Gets every change (the composition root publishes it on the event bus). */
  constructor(maxEntries: number, runStart = 1, onEvent: SpeechListener = () => {}) {
    this.#onEvent = onEvent;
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
   * When the newest speech entry was received (markers don't count), `null` before the
   * first. It stays when that entry is cleared or dropped: the screen reader did speak then.
   */
  get lastSpeechAt(): Date | null {
    return this.#lastSpeechAt;
  }

  /**
   * Stores an entry in the current session (if any) and returns it with its `seq`. A marker's text
   * is a label (`markerLabel`): trimmed, `INVALID_REQUEST` if empty or too long.
   */
  append(draft: SpeechDraft): SpeechEntry {
    const text = draft.kind === 'marker' ? markerLabel(draft.text) : draft.text;
    const entry: SpeechEntry = {
      ...draft,
      text,
      seq: this.#nextSeq++,
      sessionId: this.#currentId,
    };
    this.#entries.push(entry);
    let own = this.#bySession.get(entry.sessionId);
    if (!own) {
      own = new SeqQueue();
      this.#bySession.set(entry.sessionId, own);
    }
    own.push(entry);
    if (entry.kind === 'speech') this.#lastSpeechAt = entry.receivedAt;
    this.#trim();
    this.#onEvent({ type: 'entry', entry });
    return entry;
  }

  /**
   * Entries with `seq > since`, oldest first, at most `limit` (all without it). With
   * `sessionId`, only that session's entries (`null`: the entries outside sessions), and
   * `truncated` only when some of them were dropped. A `since` of another run is `truncated` in
   * every scope; 0 reads from the start and is not.
   */
  page(since: number, limit?: number, sessionId?: number | null): SpeechPage {
    const queue = sessionId === undefined ? this.#entries : this.#bySession.get(sessionId);
    const droppedUpToSeq =
      sessionId === undefined ? this.#droppedUpToSeq : (this.#droppedBySession.get(sessionId) ?? 0);
    const { items, hasMore } = queue?.after(since, limit) ?? { items: [], hasMore: false };
    // This run's positions are the one before its first entry up to the newest.
    const foreign = since > 0 && (since < this.#runStart - 1 || since > this.headSeq);
    return { entries: items, truncated: foreign || since < droppedUpToSeq, hasMore };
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
   * Removes the entries (and markers) of the current session or of the entries outside sessions
   * (`none`), and returns that scope's id (`null`: outside). The session stays current. `NOT_FOUND`
   * for `current` with none current or an id never given out, `INVALID_REQUEST` for an ended
   * session (delete it with `deleteSession` instead). `seq` keeps counting.
   */
  clearScope(filter: SessionFilter): number | null {
    const scope = this.resolveFilter(filter);
    if (scope === undefined) throw invalidField('session', 'must be a session id, current or none');
    if (scope !== null && scope !== this.#currentId) {
      throw invalidField(
        'session',
        'only the current session can be cleared, delete this one instead',
      );
    }
    this.#entries.removeWhere((entry) => entry.sessionId === scope);
    this.#bySession.delete(scope);
    this.#droppedBySession.delete(scope);
    this.#onEvent({ type: 'clear', sessionId: scope });
    return scope;
  }

  /** Removes all entries and the ended sessions. The current session stays current. */
  clear(): void {
    this.#entries.clear();
    this.#bySession.clear();
    this.#droppedUpToSeq = 0;
    this.#droppedBySession.clear();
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
    };
  }

  /**
   * Ends the current session, if any, and starts a new current one. Its `name`, `run` and `client`
   * are labels (`sessionLabel`): trimmed, `INVALID_REQUEST` if empty or too long.
   */
  startSession(session: NewSession): SessionStart {
    const name = sessionLabel('name', session.name);
    const run = session.run === null ? null : sessionLabel('run', session.run);
    const client = session.client === null ? null : sessionLabel('client', session.client);
    const ended = this.#end(session.startedAt);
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
   * Ends the current session and returns it, `null` if none was current. With `id`, only if that
   * session is the current one, else nothing happens (`null`); `NOT_FOUND` for an id this run
   * never gave out.
   */
  endSession(endedAt: Date, id?: number): SessionSummary | null {
    const ended = this.#end(endedAt, id);
    if (ended) this.#onEvent({ type: 'session', session: ended });
    return ended;
  }

  /** {@link endSession} without reporting it, for a change that isn't complete yet. */
  #end(endedAt: Date, id?: number): SessionSummary | null {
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
   * Removes an ended session and its entries from the buffer. `INVALID_REQUEST` for the current
   * session (end it first), `NOT_FOUND` for an id never given out. An ended session that was
   * already forgotten (its entries all dropped) is gone already: nothing to do.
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
   * The session `id` a read is limited to, `null` for the entries outside sessions (`none`),
   * `undefined` without a filter. `current` becomes the current session's id now, `active` too,
   * or `undefined` (everything) when none is current: never `NOT_FOUND`. `NOT_FOUND` for
   * `current` with none current, or an id never given out. An ended session whose entries were all
   * dropped is found: it just has no entries.
   */
  resolveFilter(filter: SessionFilter | undefined): number | null | undefined {
    if (filter === undefined) return undefined;
    if (filter === 'none') return null;
    if (filter === 'active') return this.#currentId ?? undefined;
    if (filter === 'current') {
      if (this.#currentId === null) {
        throw new AppError('NOT_FOUND', 'No session is current', { session: filter });
      }
      return this.#currentId;
    }
    if (!Number.isSafeInteger(filter) || filter < 1) {
      throw invalidField('session', 'must be a session id, current, active or none');
    }
    this.#requireIssued(filter);
    return filter;
  }

  /** `NOT_FOUND` unless this run gave out the session id. */
  #requireIssued(id: number): void {
    if (id < this.#runStart || id > this.#lastSessionId) {
      throw new AppError('NOT_FOUND', `Session ${id} does not exist`, { session: id });
    }
  }

  #statsOf(sessionId: number): SessionStats {
    const queue = this.#bySession.get(sessionId);
    if (!queue) return EMPTY_SESSION_STATS;
    return { firstSeq: queue.first()!.seq, lastSeq: queue.last()!.seq, entries: queue.size };
  }

  /** Drops the oldest entries over the cap. */
  #trim(): void {
    while (this.#entries.size > this.#maxEntries) {
      const { seq, sessionId } = this.#entries.shift()!;
      this.#droppedUpToSeq = seq;
      this.#droppedBySession.set(sessionId, seq);
      const own = this.#bySession.get(sessionId)!;
      own.shift();
      if (own.size > 0) continue;
      this.#bySession.delete(sessionId);
      // An ended session without entries is forgotten (its id stays taken).
      const session = sessionId === null ? undefined : this.#sessions.get(sessionId);
      if (session && session.endedAt !== null) this.#sessions.delete(session.id);
    }
  }
}
