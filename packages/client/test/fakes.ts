import { runInNewContext } from 'node:vm';
import type { CallOptions } from '../src/domain/call-options.js';
import {
  API_LIMITS,
  isTrimmedLabel,
  quietDeadline,
  quietEnd,
  type MarkerLevel,
} from '@screenreader-speech-capture/shared/rules';
import { httpError } from '../src/adapters/out/http/http-error.js';
import type {
  BridgeApi,
  CaptureRequest,
  ClickInput,
  InputCapture,
  KeyPress,
  SpeechFeedOptions,
  SpeechBatch,
  SpeechFeedEvent,
} from '../src/application/ports/out/bridge-api.js';
import type { Clock } from '../src/application/ports/out/clock.js';
import type { BridgeStatus } from '../src/domain/bridge-status.js';
import type {
  FocusedWindow,
  BrowserTarget,
  ForegroundWindow,
  InputResult,
} from '../src/domain/native-input.js';
import type { Session, SessionList, SessionRef, StartedSession } from '../src/domain/session.js';
import type { SpeechEntry } from '../src/domain/speech-entry.js';
import { resilientFeed } from '../src/adapters/out/http/resilient-feed.js';
import type { ConnectionOptions, StreamEvent } from '../src/adapters/out/http/speech-stream.js';
import { API_VERSION } from '@screenreader-speech-capture/shared';
import { checkApiVersion } from '../src/domain/api-version.js';
import { BridgeUnreachableError } from '../src/domain/errors.js';

/** A page of {@link FakeBridgeApi.listPage}: a batch, and whether more entries follow. */
export interface FakeSpeechPage extends SpeechBatch {
  hasMore: boolean;
}

/** Every batch of a `readSpeech` read, joined. */
export async function readAll(batches: AsyncIterable<SpeechBatch>): Promise<SpeechBatch> {
  const entries: SpeechEntry[] = [];
  let truncated = false;
  for await (const batch of batches) {
    entries.push(...batch.entries);
    truncated ||= batch.truncated;
  }
  return { entries, truncated };
}

/**
 * Virtual time: `sleep` advances `now` and runs the actions scheduled up to then, so tests can say
 * "speech arrives at 300 ms" without waiting. After each action it lets pending I/O (live feeds)
 * run, and stops early, at that action's time, when `signal` aborts meanwhile: a wait that races
 * a timer against the feed ends at the time its speech arrived.
 */
export class FakeClock implements Clock {
  #t = 0;
  #scheduled: { at: number; action: () => void }[] = [];
  readonly sleeps: number[] = [];

  now(): number {
    return this.#t;
  }

  async sleep(ms: number, signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) throw signal.reason as Error;
    this.sleeps.push(ms);
    const target = this.#t + ms;
    for (;;) {
      const due = this.#scheduled.filter((s) => s.at <= target).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      this.#scheduled.splice(this.#scheduled.indexOf(due), 1);
      this.#t = Math.max(this.#t, due.at);
      due.action();
      await new Promise((resolve) => setImmediate(resolve));
      if (signal?.aborted) throw signal.reason as Error;
    }
    this.#t = Math.max(this.#t, target);
    // As the port promises, a sleep aborted right after the call rejects too.
    await Promise.resolve();
    if (signal?.aborted) throw signal.reason as Error;
  }

  /** Runs `action` once virtual time reaches `ms`. */
  at(ms: number, action: () => void): void {
    this.#scheduled.push({ at: ms, action });
  }
}

/**
 * A {@link FakeClock} on which a sleep cancelled right away takes no time: for code that runs a
 * time limit beside a request.
 */
export class CancellableClock extends FakeClock {
  override async sleep(ms: number, signal?: AbortSignal): Promise<void> {
    await new Promise((resolve) => setImmediate(resolve));
    return super.sleep(ms, signal);
  }
}

/**
 * Virtual time that moves only when the test calls {@link advance}: for code whose timers must not
 * fire on their own, like the live feed's watchdog, while it waits for real I/O.
 * ({@link FakeClock} lets the time jump to the end of every sleep at once.)
 */
export class ManualClock implements Clock {
  #now = 0;
  readonly #timers = new Set<{ at: number; fire: () => void }>();

  now(): number {
    return this.#now;
  }

  sleep(ms: number, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(signal.reason as Error);
        return;
      }
      const onAbort = () => {
        this.#timers.delete(timer);
        reject(signal!.reason as Error);
      };
      const timer = {
        at: this.#now + ms,
        fire: () => {
          signal?.removeEventListener('abort', onAbort);
          resolve();
        },
      };
      this.#timers.add(timer);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  /** The sleeps not yet over. */
  get pending(): number {
    return this.#timers.size;
  }

  /** Moves the time on by `ms`, ending the sleeps due by then in order, each after what is due. */
  async advance(ms: number): Promise<void> {
    const target = this.#now + ms;
    for (;;) {
      await new Promise((resolve) => setImmediate(resolve));
      const [due] = [...this.#timers].filter((t) => t.at <= target).sort((a, b) => a.at - b.at);
      if (!due) break;
      this.#timers.delete(due);
      this.#now = Math.max(this.#now, due.at);
      due.fire();
    }
    this.#now = target;
  }
}

/** One open live feed of {@link FakeBridgeApi}. */
class FakeStream {
  readonly queue: StreamEvent[] = [];
  ended: { error: Error | undefined } | undefined;
  wake: (() => void) | undefined;

  readonly #session: number | undefined;

  /** With `session`, only that session's entries (`?session=` of the real stream). */
  constructor(session?: number) {
    this.#session = session;
  }

  /** `cleared`: the only scope a `clear` wiped, which a feed of another session doesn't get. */
  push(event: StreamEvent, cleared?: number | null): void {
    if (this.ended) return; // the connection is gone
    if (this.#session !== undefined && cleared !== undefined && cleared !== this.#session) return;
    const other = this.#session !== undefined && event.type === 'entry';
    if (other && event.entry.sessionId !== this.#session) return;
    this.queue.push(event);
    this.wake?.();
  }

  end(error?: Error): void {
    this.ended ??= { error };
    this.wake?.();
  }
}

/** A marker's text, trimmed, or the bridge's 400 for a blank or too long one. */
function markerLabel(label: string): string {
  if (isTrimmedLabel(label, API_LIMITS.markerLength)) return label.trim();
  throw httpError(400, 'INVALID_REQUEST', 'label must not be empty or too long');
}

const unreachable = () => new BridgeUnreachableError('http://vm:5151');

/**
 * An in-memory bridge: a seq counter that survives `clear`, sessions, live feeds and a call log.
 * It keeps the port's promises like the real bridge does (bridge-api-contract.ts).
 */
export class FakeBridgeApi implements BridgeApi {
  entries: SpeechEntry[] = [];
  /** Entries the buffer holds: a newer one drops the oldest. */
  maxEntries = Infinity;
  /** The run's first `seq` and session id; its `startedAt` is this many ms after the epoch. */
  #runStart = 1;
  #seq = 0;
  /** Session ids start at 1 again after a restart, as before API 1.29. */
  reusesSessionIds = false;
  /** Highest `seq` dropped as if the buffer were full, since the last clear. */
  #droppedUpToSeq = 0;
  /** The same per session id (`null`: outside sessions), for a session's `truncated`. */
  readonly #droppedBySession = new Map<number | null, number>();
  /** When each entry was recorded on `clock`, as the bridge's `receivedTick`. */
  readonly #ticks = new WeakMap<SpeechEntry, number>();
  /** The captures following the speech: they get each entry, also one the buffer drops later. */
  readonly #captureListeners = new Set<(entry: SpeechEntry) => void>();
  /** The window input goes to, as the bridge reports it; `undefined`: it can't tell. */
  inFront: ForegroundWindow | null | undefined;
  /**
   * How many chords of the next keys with an `expectedTarget` find its browser in front; the one
   * after them is refused. Default: all.
   */
  browserForChords = Infinity;
  /** The client name this fake bridge sees on requests (`X-SR-Speech-Client`). */
  clientName: string | null = null;
  /** Every session started and not deleted, oldest first. */
  readonly allSessions: Session[] = [];
  #lastSessionId = 0;
  #current: Session | undefined;
  apiVersion = '1.4';
  state: BridgeStatus['bridge']['state'] = 'ready';
  /** Page size the fake uses, whatever `limit` asks for, to test paging. */
  pageSize = Infinity;
  readonly calls: string[] = [];
  readonly #streams = new Set<FakeStream>();
  /** Makes the next calls reject with these errors, one per call. */
  failures: Error[] = [];
  /** Not reachable: every call rejects ({@link goDown}). */
  down = false;
  /** The live feeds connect but deliver no entries, as behind a proxy that holds them back. */
  stalled = false;
  /** The time captures (`captureKeys`, `captureClick`) and the live feed's reconnects run on. */
  clock: Clock | undefined;
  /** The `capture` of every capture request, oldest first. */
  readonly captures: CaptureRequest[] = [];
  /**
   * The browser windows `focusWindow` can find, front to back. A `title` is looked up while the
   * request runs: `titleOf` reads it then (a page's `document.title`, for example).
   */
  windows: { target: BrowserTarget; pid: number; titleOf: () => string }[] = [];

  /** Records a speech entry, as if the screen reader said `text`. */
  speak(...texts: string[]): void {
    for (const text of texts) this.#add('speech', text);
  }

  status(call?: CallOptions): Promise<BridgeStatus> {
    this.calls.push('status');
    return this.#fail(call) ?? Promise.resolve(this.#snapshot());
  }

  async currentSessionId(call?: CallOptions): Promise<number> {
    const { current } = (await this.status(call)).session;
    if (!current) throw httpError(404, 'NOT_FOUND', 'No session is current');
    return current.id;
  }

  async *readSpeech(
    query: { since: number; session?: SessionRef | undefined; batchSize?: number | undefined },
    call?: CallOptions,
  ): AsyncGenerator<SpeechBatch> {
    let since = query.since;
    for (;;) {
      call?.signal?.throwIfAborted();
      const page = await this.listPage({ since, limit: query.batchSize, session: query.session });
      yield { entries: page.entries, truncated: page.truncated };
      const last = page.entries.at(-1);
      if (!page.hasMore || last === undefined) return;
      since = last.seq;
    }
  }

  /**
   * One page of the buffer, as `GET /speech` answers: what {@link readSpeech} reads batch by batch.
   * Tests replace it to act between two batches.
   */
  listPage(query: {
    since: number;
    limit?: number | undefined;
    session?: SessionRef | undefined;
  }): Promise<FakeSpeechPage> {
    const { session } = query;
    this.calls.push(`list ${query.since}${session === undefined ? '' : ` session=${session}`}`);
    const failure = this.#fail();
    if (failure) return failure;
    let sessionId: number | undefined;
    try {
      sessionId = this.#resolve(session);
    } catch (error) {
      return Promise.reject(error as Error);
    }
    // Like the bridge: a `since` above every seq handed out reads from the start.
    const from = query.since > this.#seq ? 0 : query.since;
    const after = this.entries.filter(
      (e) => e.seq > from && (sessionId === undefined || e.sessionId === sessionId),
    );
    const size = Math.min(query.limit ?? Infinity, this.pageSize);
    return Promise.resolve({
      entries: after.slice(0, size),
      truncated: this.#foreign(query.since) || query.since < this.#dropped(sessionId),
      hasMore: after.length > size,
    });
  }

  clear(session?: SessionRef | 'none', call?: CallOptions): Promise<void> {
    this.calls.push(session === undefined ? 'clear' : `clear ${String(session)}`);
    const failure = this.#fail(call);
    if (failure) return failure;
    if (session !== undefined && (session !== 'active' || this.#current)) {
      const id =
        session === 'none'
          ? null
          : session === 'current' || session === 'active'
            ? this.#current?.id
            : session;
      if (id === undefined) {
        return Promise.reject(httpError(404, 'NOT_FOUND', 'No session is current'));
      }
      if (id !== null && id !== this.#current?.id) {
        return Promise.reject(httpError(400, 'INVALID_REQUEST', 'only the current session'));
      }
      this.entries = this.entries.filter((e) => e.sessionId !== id);
      this.#droppedBySession.delete(id);
      this.emit({ type: 'clear' }, id);
      return Promise.resolve();
    }
    this.entries = [];
    this.#forgetDrops();
    this.emit({ type: 'clear' });
    return Promise.resolve();
  }

  mark(label: string, level: MarkerLevel = 'info', call?: CallOptions): Promise<SpeechEntry> {
    this.calls.push(`mark ${label}${level === 'info' ? '' : ` level=${level}`}`);
    const failure = this.#fail(call);
    if (failure) return failure;
    try {
      return Promise.resolve(this.#add('marker', markerLabel(label), level));
    } catch (error) {
      return Promise.reject(error as Error);
    }
  }

  latestMarker(
    label: string,
    session?: SessionRef,
    call?: CallOptions,
  ): Promise<SpeechEntry | null> {
    this.calls.push(`latest marker ${label}${session === undefined ? '' : ` session=${session}`}`);
    const failure = this.#fail(call);
    if (failure) return failure;
    let sessionId: number | undefined;
    let text: string;
    try {
      sessionId = this.#resolve(session);
      text = markerLabel(label);
    } catch (error) {
      return Promise.reject(error as Error);
    }
    const found = this.entries.findLast(
      (e) =>
        e.kind === 'marker' &&
        e.text === text &&
        (sessionId === undefined || e.sessionId === sessionId),
    );
    return Promise.resolve(found ?? null);
  }

  startSession(
    request: { name: string; run?: string | undefined },
    call?: CallOptions,
  ): Promise<StartedSession> {
    this.calls.push(`start ${request.name}`);
    const failure = this.#fail(call);
    if (failure) return failure;
    const previous = this.#current;
    this.#endCurrent();
    const session: Session = {
      id: ++this.#lastSessionId,
      name: request.name,
      run: request.run ?? null,
      client: this.clientName,
      startedAt: new Date(0).toISOString(),
      endedAt: null,
      startSeq: this.#seq,
      firstSeq: null,
      lastSeq: null,
      entries: 0,
      errorMarkers: 0,
    };
    this.allSessions.push(session);
    this.#current = session;
    this.emit({ type: 'session', session: this.#view(session) });
    const replaced = previous && previous.client !== session.client ? this.#view(previous) : null;
    return Promise.resolve({ ...session, replaced });
  }

  endSession(session?: number, call?: CallOptions): Promise<boolean> {
    this.calls.push(session === undefined ? 'end' : `end ${session}`);
    const failure = this.#fail(call);
    if (failure) return failure;
    // As the port promises: only the named session, if it is current.
    if (session !== undefined && this.#current?.id !== session) return Promise.resolve(false);
    this.#endCurrent();
    return Promise.resolve(true);
  }

  deleteSession(id: number, call?: CallOptions): Promise<void> {
    this.calls.push(`delete ${id}`);
    const failure = this.#fail(call);
    if (failure) return failure;
    try {
      this.#requireIssued(id);
    } catch (error) {
      return Promise.reject(error as Error);
    }
    const found = this.allSessions.find((s) => s.id === id);
    // Already deleted or forgotten: nothing to do.
    if (!found) return Promise.resolve();
    if (found.id === this.#current?.id) {
      return Promise.reject(
        httpError(400, 'INVALID_REQUEST', 'the current session cannot be deleted'),
      );
    }
    this.allSessions.splice(this.allSessions.indexOf(found), 1);
    this.entries = this.entries.filter((e) => e.sessionId !== id);
    this.#droppedBySession.delete(id);
    return Promise.resolve();
  }

  listSessions(call?: CallOptions): Promise<SessionList> {
    this.calls.push('sessions');
    const failure = this.#fail(call);
    if (failure) return failure;
    return Promise.resolve({
      sessions: this.#listed().reverse(),
      currentId: this.#current?.id ?? null,
    });
  }

  /** The sessions with entries in the buffer, and the current one, oldest first. */
  #listed(): Session[] {
    return this.allSessions
      .map((s) => this.#view(s))
      .filter((s) => s.entries > 0 || s.id === this.#current?.id);
  }

  /** A session as the bridge describes it: by what is left of it in the buffer. */
  #view(session: Session): Session {
    const own = this.entries.filter((e) => e.sessionId === session.id);
    return {
      ...session,
      firstSeq: own[0]?.seq ?? null,
      lastSeq: own.at(-1)?.seq ?? null,
      entries: own.length,
      errorMarkers: own.filter((e) => e.level === 'error').length,
    };
  }

  click(request: ClickInput, call?: CallOptions): Promise<InputResult> {
    const click = `${request.button ?? 'left'} ${request.x},${request.y}`;
    this.calls.push(`click ${click}${request.mark === false ? ' mark=false' : ''}`);
    return this.#fail(call) ?? Promise.resolve(this.#send(`click: ${click}`, request.mark));
  }

  pressKeys(request: KeyPress, call?: CallOptions): Promise<InputResult> {
    const keys = typeof request.keys === 'string' ? request.keys : request.keys.join(' ');
    this.calls.push(
      `keys ${keys}${request.delayMs === undefined ? '' : ` delay=${request.delayMs}`}` +
        (request.expectedTarget === undefined ? '' : ` expect=${request.expectedTarget}`) +
        (request.mark === false ? ' mark=false' : ''),
    );
    const failure = this.#fail(call);
    if (failure) return failure;
    const totalChords = typeof request.keys === 'string' ? 1 : request.keys.length;
    const { expectedTarget } = request;
    if (expectedTarget !== undefined && this.browserForChords < totalChords) {
      const sentChords = this.browserForChords;
      // Like the bridge: the marker comes with the first chord sent.
      if (sentChords > 0) this.#send(`keys: ${keys}`, request.mark);
      const message = `${sentChords} of ${totalChords} chords sent: another window is in front`;
      const details = { expectedTarget, sentChords, totalChords };
      return Promise.reject(httpError(409, 'WRONG_WINDOW', message, { details }));
    }
    return Promise.resolve(this.#send(`keys: ${keys}`, request.mark));
  }

  /** Marks the input in the log as the bridge does, then says where it went. */
  #send(label: string, mark = true): InputResult {
    if (mark) this.#markedSeq = this.#add('marker', label).seq;
    return this.#sentTo();
  }

  #sentTo(): InputResult {
    return this.inFront === undefined ? {} : { window: this.inFront };
  }

  focusWindow(
    request: { target: BrowserTarget; title?: string | undefined },
    call?: CallOptions,
  ): Promise<FocusedWindow> {
    this.calls.push(
      `focus ${request.target}${request.title === undefined ? '' : ` "${request.title}"`}`,
    );
    const failure = this.#fail(call);
    if (failure) return failure;
    const found = this.windows.find(
      (w) =>
        w.target === request.target &&
        (request.title === undefined || w.titleOf().includes(request.title)),
    );
    if (!found) return Promise.reject(httpError(404, 'NOT_FOUND', 'No such window'));
    this.#add('marker', `focus: ${request.target}`);
    return Promise.resolve({ title: found.titleOf(), pid: found.pid });
  }

  captureClick(
    request: ClickInput & { capture: CaptureRequest },
    call?: CallOptions,
  ): Promise<InputCapture> {
    return this.#capture(request.capture, () => this.click(request, call), 0, call);
  }

  captureKeys(
    request: KeyPress & { capture: CaptureRequest },
    call?: CallOptions,
  ): Promise<InputCapture> {
    const chords = typeof request.keys === 'string' ? 1 : request.keys.length;
    const pause = (chords - 1) * (request.delayMs ?? API_LIMITS.input.delayMs.default);
    return this.#capture(request.capture, () => this.pressKeys(request, call), pause, call);
  }

  /**
   * Like the bridge: the start before the input, then the speech after it until it paused for
   * `quietForMs`, none came within `firstWithinMs`, or `timeoutMs` ran out, timed by when each
   * entry was recorded. `delayMs` passes between the chords of a sequence. `settleMs` is only
   * recorded.
   */
  async #capture(
    capture: CaptureRequest,
    send: () => Promise<InputResult>,
    pause: number,
    call?: CallOptions,
  ): Promise<InputCapture> {
    const clock = this.clock;
    if (!clock) throw new Error('FakeBridgeApi.clock is needed for a capture');
    this.captures.push(capture);
    const limits = API_LIMITS.capture;
    const timing = {
      quietFor: capture.quietForMs ?? limits.quietForMs.default,
      firstWithin: capture.firstWithinMs ?? limits.firstWithinMs.default,
      timeout: capture.timeoutMs ?? limits.timeoutMs.default,
    };
    const head = this.#seq;
    this.#markedSeq = undefined;
    // The bridge collects from the input on, whatever a clear or a full buffer removes meanwhile.
    const whileSending: SpeechEntry[] = [];
    const collect = (entry: SpeechEntry) => void whileSending.push(entry);
    this.#captureListeners.add(collect);
    let sent: InputResult;
    try {
      sent = await send();
      if (pause > 0) await clock.sleep(pause, call?.signal);
    } finally {
      this.#captureListeners.delete(collect);
    }
    // The bridge reads the start after the input's marker.
    const startSeq = this.#markedSeq ?? head;
    const start = clock.now();

    const entries: SpeechEntry[] = [];
    let omitted = 0;
    let last: number | undefined;
    let woken: AbortController | undefined;
    const hear = (entry: SpeechEntry) => {
      if (entry.seq <= startSeq || entry.kind !== 'speech') return;
      const at = this.#ticks.get(entry) ?? start;
      if (at > quietDeadline(start, timing, last)) return;
      last = at;
      if (entries.length < limits.entries) entries.push(entry);
      else omitted++;
      woken?.abort();
    };
    whileSending.forEach(hear);
    this.#captureListeners.add(hear);
    try {
      for (;;) {
        const wait = quietDeadline(start, timing, last) - clock.now();
        if (wait <= 0) break;
        woken = new AbortController();
        const signals = call?.signal ? [call.signal, woken.signal] : [woken.signal];
        try {
          await clock.sleep(wait, AbortSignal.any(signals));
        } catch {
          // Woken by speech, to wait for the new deadline.
          call?.signal?.throwIfAborted();
        }
      }
    } finally {
      this.#captureListeners.delete(hear);
    }
    const status = quietEnd(start, timing, last);
    return { ...sent, status, startSeq, entries, omitted, truncated: false };
  }

  /** The adapter's own reconnect loop over this fake's connections, so the two can't drift. */
  speechFeed(options: SpeechFeedOptions): AsyncGenerator<SpeechFeedEvent> {
    const { clock } = this;
    if (!clock) throw new Error('FakeBridgeApi.clock is needed for the live feed');
    return resilientFeed((connection) => this.#connect(connection), clock, options);
  }

  /** One connection to the live feed. */
  async *#connect(options: ConnectionOptions): AsyncGenerator<StreamEvent> {
    const { lastEventId, session, signal } = options;
    this.calls.push(`stream ${lastEventId}${session === undefined ? '' : ` session=${session}`}`);
    // A macrotask before a connection fails, as on a real socket: otherwise the reconnect loop runs
    // in microtasks only under a virtual clock, and no timer ever gets to end the wait.
    if (this.down) await new Promise((resolve) => setImmediate(resolve));
    await this.#fail();
    if (session !== undefined) this.#requireIssued(session);
    const stream = new FakeStream(session);
    // Like the bridge: a cursor above every seq handed out is a gap, replayed from the start.
    const stale = lastEventId !== null && lastEventId > this.#seq;
    const since = stale ? 0 : lastEventId;
    if (lastEventId === null) stream.push({ type: 'position', seq: this.#seq });
    if (stale || (since !== null && (this.#foreign(since) || since < this.#dropped(session)))) {
      stream.push({ type: 'truncated' });
    }
    if (since !== null && !this.stalled) {
      for (const entry of this.entries) {
        if (entry.seq > since) stream.push({ type: 'entry', entry });
      }
    }
    this.#streams.add(stream);
    const close = () => stream.end();
    // Like `fetch`, a signal that aborted before the connection ends it at once.
    if (signal.aborted) close();
    signal.addEventListener('abort', close, { once: true });
    try {
      for (;;) {
        const event = stream.queue.shift();
        if (event) {
          yield event;
          continue;
        }
        if (stream.ended) {
          if (stream.ended.error) throw stream.ended.error;
          return;
        }
        await new Promise<void>((resolve) => (stream.wake = resolve));
        stream.wake = undefined;
      }
    } finally {
      this.#streams.delete(stream);
      signal.removeEventListener('abort', close);
    }
  }

  /** Number of open live feeds. */
  get openStreams(): number {
    return this.#streams.size;
  }

  /** Sends `event` to every open live feed. */
  emit(event: SpeechFeedEvent, cleared?: number | null): void {
    if (this.stalled && event.type === 'entry') return;
    for (const stream of this.#streams) stream.push(event, cleared);
  }

  /** The bridge stops answering: open feeds drop and every call rejects as unreachable. */
  goDown(): void {
    this.down = true;
    this.dropStreams(unreachable());
  }

  /** Drops the oldest `n` entries, as the bridge does when its buffer is full. */
  dropOldest(n: number): void {
    for (const { seq, sessionId } of this.entries.splice(0, n)) {
      this.#droppedUpToSeq = seq;
      this.#droppedBySession.set(sessionId, seq);
    }
  }

  /** Ends every open live feed after the events already sent, with `error` or normally. */
  dropStreams(error?: Error): void {
    for (const stream of this.#streams) stream.end(error);
  }

  /**
   * A new bridge run, 1000 ms later: `seq` and session ids go on from its start (the real bridge
   * takes the start time), the buffer is empty, open feeds drop.
   */
  restart(): void {
    this.down = false;
    this.#runStart += 1000;
    this.#seq = this.#runStart - 1;
    this.entries = [];
    this.#forgetDrops();
    this.allSessions.length = 0;
    this.#lastSessionId = this.reusesSessionIds ? 0 : this.#runStart - 1;
    this.#current = undefined;
    this.dropStreams(new Error('restarted'));
  }

  /** A `since` that isn't from this run, as the bridge sees it. */
  #foreign(since: number): boolean {
    return since > 0 && (since < this.#runStart - 1 || since > this.#seq);
  }

  /** The scope a read is limited to, as the bridge resolves `session` (`undefined`: all). */
  #resolve(session: SessionRef | undefined): number | undefined {
    if (session === undefined) return undefined;
    // `active`: the current session, or no filter when none is current (API 1.23).
    if (session === 'active') return this.#current?.id;
    if (session === 'current') {
      if (!this.#current) throw httpError(404, 'NOT_FOUND', 'No session is current');
      return this.#current.id;
    }
    this.#requireIssued(session);
    return session;
  }

  /** As the bridge: any id of this run is known, also a deleted or forgotten session's. */
  #requireIssued(id: number): void {
    const firstId = this.reusesSessionIds ? 1 : this.#runStart;
    if (id < firstId || id > this.#lastSessionId) {
      throw httpError(404, 'NOT_FOUND', `Session ${id} does not exist`);
    }
  }

  /** The highest `seq` dropped from a scope. */
  #dropped(session: number | undefined): number {
    if (session === undefined) return this.#droppedUpToSeq;
    return this.#droppedBySession.get(session) ?? 0;
  }

  #forgetDrops(): void {
    this.#droppedUpToSeq = 0;
    this.#droppedBySession.clear();
  }

  /** The `seq` of the last input's marker. */
  #markedSeq: number | undefined;

  #add(kind: SpeechEntry['kind'], text: string, level: MarkerLevel = 'info'): SpeechEntry {
    const entry: SpeechEntry = {
      seq: ++this.#seq,
      kind,
      text,
      receivedAt: new Date(0).toISOString(),
      source: kind === 'speech' ? 'tcp' : 'api',
      voice: null,
      connectionId: kind === 'speech' ? 1 : null,
      sessionId: this.#current?.id ?? null,
      level,
    };
    this.entries.push(entry);
    this.#ticks.set(entry, this.clock?.now() ?? 0);
    for (const hear of this.#captureListeners) hear(entry);
    if (this.entries.length > this.maxEntries) {
      this.dropOldest(this.entries.length - this.maxEntries);
    }
    this.emit({ type: 'entry', entry });
    return entry;
  }

  #endCurrent(): void {
    if (!this.#current) return;
    this.#current.endedAt = new Date(0).toISOString();
    this.emit({ type: 'session', session: this.#view(this.#current) });
    this.#current = undefined;
  }

  /**
   * The next of `failures`, or an `IncompatibleBridgeError` for another major `apiVersion`, as
   * `FetchBridgeApi` checks the version header of every answer.
   */
  #fail(call?: CallOptions): Promise<never> | undefined {
    if (call?.signal?.aborted) return Promise.reject(call.signal.reason as Error);
    if (this.down) return Promise.reject(unreachable());
    const error = this.failures.shift();
    if (error) return Promise.reject(error);
    try {
      checkApiVersion(this.apiVersion, API_VERSION);
    } catch (incompatible) {
      if (incompatible instanceof Error) return Promise.reject(incompatible);
      throw incompatible;
    }
    return undefined;
  }

  #snapshot(): BridgeStatus {
    return {
      bridge: {
        version: '0.0.0',
        apiVersion: this.apiVersion,
        state: this.state,
        startedAt: new Date(this.#runStart).toISOString(),
      },
      tcp: {
        listening: true,
        host: '127.0.0.1',
        port: 4449,
        encoding: 'windows-1252',
        connections: [],
        lastSpeechAt: null,
      },
      buffer: {
        size: this.entries.length,
        maxEntries: Number.isFinite(this.maxEntries) ? this.maxEntries : 10_000,
        firstSeq: this.entries[0]?.seq ?? null,
        lastSeq: this.entries.at(-1)?.seq ?? null,
        headSeq: this.#seq,
      },
      playwright: {
        state: 'stopped',
        version: '1.65.0',
        port: 3000,
        restarts: 0,
        exitCode: null,
        lastError: null,
      },
      session: {
        current: this.#current ? this.#view(this.#current) : null,
        count: this.#listed().length,
      },
      input: {
        native: { available: true, backend: 'robotjs', reason: null },
        focus: { available: true, backend: 'koffi', reason: null },
        guardKeys: true,
      },
    };
  }
}

/** A `<title>` of a {@link FakePage}; the scripts tell it from an SVG's by its class. */
class FakeTitleElement {
  text: string;
  readonly #siblings: FakeTitleElement[];

  constructor(text: string, siblings: FakeTitleElement[]) {
    this.text = text;
    this.#siblings = siblings;
  }

  remove(): void {
    this.#siblings.splice(this.#siblings.indexOf(this), 1);
  }
}

/**
 * A browser page as `setFocus` and the fixture use it: scripts that use `document` run on a
 * document that has only titles, the geometry script answers `geometry`, `reload` is counted.
 */
export class FakePage {
  /** Every title it was given, oldest first. */
  readonly titles: string[] = [];
  reloads = 0;
  /** How often `bringToFront()` (Playwright's: the active tab, with the keyboard focus) ran. */
  focused = 0;

  readonly #geometry: unknown;
  readonly #titleElements: FakeTitleElement[] = [];

  /** `title: null` is a page whose head is still loading: {@link parseTitle} adds its title. */
  constructor(geometry: unknown = {}, { title = 'Checkout' }: { title?: string | null } = {}) {
    this.#geometry = geometry;
    if (title !== null) this.parseTitle(title);
  }

  /** As `document.title`: the first `<title>`, created when one is set and there is none. */
  get title(): string {
    return this.#titleElements[0]?.text ?? '';
  }

  set title(text: string) {
    this.titles.push(text);
    const [first] = this.#titleElements;
    if (first) first.text = text;
    else this.parseTitle(text);
  }

  /** The parser reaches a `<title>` in the page's head. */
  parseTitle(text: string): void {
    this.#titleElements.push(new FakeTitleElement(text, this.#titleElements));
  }

  bringToFront(): Promise<void> {
    this.focused++;
    return Promise.resolve();
  }

  evaluate(expression: string): Promise<unknown> {
    if (!expression.includes('document.')) return Promise.resolve(this.#geometry);
    const elements = this.#titleElements;
    const setTitle = (text: string) => (this.title = text);
    const getTitle = () => this.title;
    const document = {
      get title() {
        return getTitle();
      },
      set title(text: string) {
        setTitle(text);
      },
      getElementsByTagName: () => elements,
    };
    return Promise.resolve(
      runInNewContext(expression, { document, HTMLTitleElement: FakeTitleElement }) as unknown,
    );
  }

  reload(): Promise<void> {
    this.reloads++;
    return Promise.resolve();
  }
}
