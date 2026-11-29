import { API_LIMITS } from '@screenreader-speech-capture/shared';
import type { CallOptions } from '../../domain/call-options.js';
import {
  BridgeHttpError,
  BridgeNotReadyError,
  BridgeUnreachableError,
  SpeechTimeoutError,
  SpeechTruncatedError,
} from '../../domain/errors.js';
import type { BridgeStatus } from '../../domain/bridge-status.js';
import { duration } from '../../domain/duration.js';
import type { SessionList, SessionRef, StartedSession } from '../../domain/session.js';
import type { SpeechCursor } from '../../domain/speech-cursor.js';
import { isSpeech, type SpeechEntry } from '../../domain/speech-entry.js';
import { advanceSequence, toMatcher, type SpeechMatch } from '../../domain/text-match.js';
import type {
  ClearOptions,
  EndSessionOptions,
  FindMarkerOptions,
  GetSpeechOptions,
  GetTextOptions,
  OnSpeechOptions,
  ReadyOptions,
  Recording,
  RecordOptions,
  SilenceOptions,
  SilenceResult,
  SpeechCapture,
  StartSessionOptions,
  WaitOptions,
} from '../ports/in/speech-capture.js';
import type { BridgeApi } from '../ports/out/bridge-api.js';
import type { Clock } from '../ports/out/clock.js';
import { startLiveFeed } from './live-feed.js';
import { silenceFailure } from './silence.js';
import { speechEvents } from './speech-events.js';

interface SpeechCaptureServiceDeps {
  api: BridgeApi;
  clock: Clock;
  /** Shared with the client's recordings of native input. */
  cursor: SpeechCursor;
}

/** Largest `limit` the bridge accepts for `GET /api/v1/speech`. */
const MAX_PAGE = API_LIMITS.list.max;

/** Entries a timeout error holds at most: the last ones seen, as on the bridge. */
const MAX_SEEN = API_LIMITS.wait.seen;

function remember(seen: SpeechEntry[], entries: SpeechEntry[]): void {
  seen.push(...entries);
  if (seen.length > MAX_SEEN) seen.splice(0, seen.length - MAX_SEEN);
}

const DEFAULTS = {
  timeout: 5000,
  // The same as a capture on the bridge (`NativeInput.recordKeys`).
  quietFor: API_LIMITS.capture.quietForMs.default,
  silenceTimeout: API_LIMITS.capture.timeoutMs.default,
  firstWithin: API_LIMITS.capture.firstWithinMs.default,
  readyTimeout: 120_000,
};

/** How often `waitForReady` asks for the status. */
const READY_POLL_MS = 500;

export class SpeechCaptureService implements SpeechCapture {
  constructor(private readonly deps: SpeechCaptureServiceDeps) {}

  cursor(): number {
    return this.deps.cursor.seq;
  }

  setCursor(seq: number): void {
    if (!Number.isSafeInteger(seq) || seq < 0) {
      throw new RangeError(`The cursor must be a seq (an integer >= 0), got ${seq}`);
    }
    this.deps.cursor.moveTo(seq);
  }

  /**
   * Where a wait starts, taken when it is called (before any `await`): its `since` (the cursor
   * unless given) and how it moves the cursor afterwards. Call order decides, not when the wait
   * gets to read.
   */
  #start(options: WaitOptions): { options: WaitOptions; advance: (seq: number) => void } {
    return {
      options: { ...options, since: options.since ?? this.cursor() },
      advance: this.deps.cursor.track(),
    };
  }

  async getSpeech(options: GetSpeechOptions = {}): Promise<SpeechEntry[]> {
    // Read when the call starts, so a cursor move after it doesn't change this read.
    const since = options.since ?? this.cursor();
    const { entries, truncated } = await this.fetchSince(since, options);
    const wanted = options.includeMarkers ? entries : entries.filter(isSpeech);
    const result = options.limit === undefined ? wanted : wanted.slice(0, options.limit);
    // A transcript with a gap is worse than none: a test would assert on the wrong speech.
    if (truncated && !options.allowTruncated) throw new SpeechTruncatedError(since, result);
    return result;
  }

  async getText(options: GetTextOptions = {}): Promise<string> {
    const entries = await this.getSpeech({
      since: options.since,
      session: options.session,
      allowTruncated: options.allowTruncated,
      signal: options.signal,
    });
    return entries.map((e) => e.text).join(options.separator ?? '\n');
  }

  async clear(options: ClearOptions = {}): Promise<void> {
    if (options.session !== undefined) {
      // One scope: the session goes on and the cursor stays, `seq` only rises.
      await this.deps.api.clear(options.session, { signal: options.signal });
      return;
    }
    await this.deps.api.clear(undefined, { signal: options.signal });
    // seq survives a clear, so everything in the buffer from now on is newer than the clear.
    this.deps.cursor.moveTo(0);
  }

  async startSession(name: string, options: StartSessionOptions = {}): Promise<StartedSession> {
    const session = await this.deps.api.startSession(
      { name, run: options.run },
      { signal: options.signal },
    );
    // Everything after `startSeq` belongs to the session (or a later one).
    this.deps.cursor.moveTo(session.startSeq);
    return session;
  }

  async endSession(options: EndSessionOptions = {}): Promise<boolean> {
    const { api } = this.deps;
    const { session, signal } = options;
    if (session === undefined) return api.endSession(undefined, { signal });
    if (!Number.isSafeInteger(session) || session < 1) {
      throw new RangeError(`The session must be an id (an integer >= 1), got ${session}`);
    }
    // A bridge before API 1.25 ignores the id and ends whatever is current: look before asking.
    if ((await api.listSessions({ signal })).currentId !== session) return false;
    try {
      return await api.endSession(session, { signal });
    } catch (error) {
      if (!(error instanceof BridgeHttpError)) throw error;
      // A restarted bridge that never gave out the id.
      if (error.status === 404) return false;
      // API 1.25 and 1.26 refuse the parameter. The session was current a moment ago.
      if (refusesParameter(error)) return api.endSession(undefined, { signal });
      throw error;
    }
  }

  async deleteSession(id: number, options?: CallOptions): Promise<void> {
    await this.deps.api.deleteSession(id, options);
  }

  async sessions(options?: CallOptions): Promise<SessionList> {
    return this.deps.api.listSessions(options);
  }

  async mark(label: string, options?: CallOptions): Promise<SpeechEntry> {
    return this.deps.api.mark(label, options);
  }

  async findMarker(
    label: string,
    options: FindMarkerOptions = {},
  ): Promise<SpeechEntry | undefined> {
    const { session, signal } = options;
    return (await this.deps.api.latestMarker(label, session, { signal })) ?? undefined;
  }

  async status(options?: CallOptions): Promise<BridgeStatus> {
    return this.deps.api.status(options);
  }

  async waitForReady(options: ReadyOptions = {}): Promise<BridgeStatus> {
    const { clock } = this.deps;
    const { signal } = options;
    const timeout = duration('timeout', options.timeout ?? DEFAULTS.readyTimeout);
    const deadline = clock.now() + timeout;
    let last: string;
    for (;;) {
      signal?.throwIfAborted();
      try {
        const status = await this.status({ signal });
        if (status.bridge.state === 'ready') return status;
        last = `state is ${status.bridge.state}`;
      } catch (error) {
        signal?.throwIfAborted();
        const starting = error instanceof BridgeHttpError && error.status === 503;
        if (!(error instanceof BridgeUnreachableError) && !starting) throw error;
        last = error.message;
      }
      const left = deadline - clock.now();
      if (left <= 0) {
        throw new BridgeNotReadyError(`The bridge was not ready within ${timeout} ms: ${last}`);
      }
      await this.pause(Math.min(READY_POLL_MS, left), signal);
    }
  }

  async waitForOutput(match: SpeechMatch, options: WaitOptions = {}): Promise<SpeechEntry> {
    const test = toMatcher(match, options);
    const start = this.#start(options);
    const entry = await this.search(
      start.options,
      (entries) => entries.find(test),
      `No speech matched ${describe(match)}`,
    );
    start.advance(entry.seq);
    return entry;
  }

  async waitForSequence(
    matches: readonly SpeechMatch[],
    options: WaitOptions = {},
  ): Promise<SpeechEntry[]> {
    if (matches.length === 0) throw new TypeError('waitForSequence needs at least one match');
    const matchers = matches.map((m) => toMatcher(m, options));
    const start = this.#start(options);
    let found: SpeechEntry[] = [];
    const result = await this.search(
      start.options,
      (entries) => {
        found = advanceSequence(matchers, found, entries);
        return found.length === matchers.length ? found : undefined;
      },
      () =>
        `Only ${found.length} of ${matches.length} matches occurred in order ` +
        `(next: ${describe(matches[found.length]!)})`,
    );
    start.advance(result.at(-1)!.seq);
    return result;
  }

  async waitForSilence(options: SilenceOptions = {}): Promise<SilenceResult> {
    const { since } = options;
    const quietFor = duration('quietFor', options.quietFor ?? DEFAULTS.quietFor);
    let firstWithin =
      options.firstWithin ?? (since === undefined ? undefined : DEFAULTS.firstWithin);
    if (firstWithin !== undefined) firstWithin = duration('firstWithin', firstWithin);
    const timeout = duration(
      'timeout',
      options.timeout ??
        Math.max(DEFAULTS.silenceTimeout, firstWithin === undefined ? 0 : firstWithin + quietFor),
    );
    const { signal } = options;
    const from: Position = since === undefined ? await this.end(signal) : { seq: since };
    const settled = await this.settle({
      signal,
      since: from.seq,
      quietFor,
      timeout,
      ...(firstWithin === undefined ? {} : { firstWithin }),
    });
    // Something is missing: a restart, or only the gap a scoped clear leaves behind?
    const restarted = settled.truncated && (await this.restarted(from, signal));
    // Besides a restart, only a `since` of the caller can reach back to dropped speech.
    const gap = restarted || (since !== undefined && settled.truncated);
    if (!settled.silent) {
      throw new SpeechTimeoutError(silenceFailure(quietFor, timeout), settled.seen, gap);
    }
    if (restarted) {
      throw new SpeechTimeoutError(
        `Can't tell what was said since seq ${from.seq}: the bridge restarted`,
        settled.seen,
        true,
        undefined,
        null,
      );
    }
    if (firstWithin === undefined || settled.spoken) return { status: 'silent' };
    // Nothing seen. "No speech" needs all of `firstWithin`, and nothing that was dropped.
    if (gap) throw new SpeechTimeoutError(`No speech left to see within ${timeout} ms`, [], true);
    if (timeout < firstWithin) {
      throw new SpeechTimeoutError(
        `No speech seen within ${timeout} ms, less than the ${firstWithin} ms the first speech ` +
          'may take',
        [],
      );
    }
    return { status: 'no-speech' };
  }

  async record<T>(fn: () => T | Promise<T>, options: RecordOptions = {}): Promise<Recording<T>> {
    // Checked before `fn` runs: it may act on the page.
    const quietFor = duration('quietFor', options.quietFor ?? DEFAULTS.quietFor);
    const timeout = duration('timeout', options.timeout ?? DEFAULTS.silenceTimeout);
    const firstWithin = duration('firstWithin', options.firstWithin ?? DEFAULTS.firstWithin);
    const { signal } = options;
    signal?.throwIfAborted();
    const advance = this.deps.cursor.track();
    const start = (await this.end(signal)).seq;
    // Also given up while the start was read.
    signal?.throwIfAborted();
    const result = await fn();
    // Followed from `start`, so speech spoken while `fn` ran counts as the first speech too.
    const { silent } = await this.settle({
      since: start,
      quietFor,
      timeout,
      firstWithin,
      signal,
    });
    const { entries, truncated } = await this.fetchSince(start, { signal });
    const speech = entries.filter(isSpeech);
    // The whole recording, not only the last entries seen: it is what the caller judges.
    if (!silent) throw new SpeechTimeoutError(silenceFailure(quietFor, timeout), speech, truncated);
    // Nothing said: what was there before the recording is behind the cursor all the same.
    advance(entries.at(-1)?.seq ?? start);
    return { result, entries: speech, truncated };
  }

  onSpeech(listener: (entry: SpeechEntry) => void, options: OnSpeechOptions = {}): () => void {
    const { api, clock } = this.deps;
    return startLiveFeed({ api, clock }, listener, options);
  }

  /**
   * Follows the speech after `since` until nothing was spoken for `quietFor` ms. Without
   * `firstWithin`, silence is counted from the call. With it, the first speech (also replayed
   * entries after `since`) may take up to `firstWithin` ms, and silence is counted from there; if
   * none comes in that time, it is silent. Not silent: speech went on until `timeout`.
   *
   * A quiet live feed proves nothing: it is also quiet when the bridge is gone. So the buffer is
   * read before the verdict, and rejects the call if it can't be. Speech found only there counts
   * from that read.
   */
  private async settle(options: {
    since: number;
    quietFor: number;
    timeout: number;
    firstWithin?: number;
    signal?: AbortSignal | undefined;
  }): Promise<{ silent: boolean; spoken: boolean; truncated: boolean; seen: SpeechEntry[] }> {
    const { clock } = this.deps;
    const { since, quietFor, timeout, firstWithin, signal } = options;
    const start = clock.now();
    // Speech may have arrived just before the call, so silence is counted from the call.
    let lastSpeech = firstWithin === undefined ? start : undefined;
    const deadline = start + timeout;
    const seen: SpeechEntry[] = [];
    let last = since;
    let truncated = false;
    const end = () => (lastSpeech === undefined ? start + firstWithin! : lastSpeech + quietFor);
    const left = () => Math.min(end(), deadline) - clock.now();
    for (;;) {
      const ms = left();
      if (ms > 0) {
        await this.follow(
          { since: last, signal },
          ms,
          (entry, timer) => {
            last = entry.seq;
            if (!isSpeech(entry)) return undefined;
            remember(seen, [entry]);
            lastSpeech = clock.now();
            timer.set(left());
            return undefined;
          },
          () => (truncated = true),
        );
      }
      const page = await this.fetchSince(last, { signal });
      truncated ||= page.truncated;
      last = page.entries.at(-1)?.seq ?? last;
      const missed = page.entries.filter(isSpeech);
      // Dropped entries count as speech, but only with newer ones left to read past: after a
      // scoped clear the bridge can keep saying `truncated` about an empty read.
      if (missed.length === 0 && !(page.truncated && page.entries.length > 0)) break;
      remember(seen, missed);
      lastSpeech = clock.now();
      if (lastSpeech >= deadline) break;
    }
    // The timer ran out at the earlier of the two; timers may fire a little early, so don't
    // compare with `now()`. Nothing spoken at all is silence, whatever `firstWithin` was.
    const silent = lastSpeech === undefined || lastSpeech + quietFor <= deadline;
    return { silent, spoken: lastSpeech !== undefined, truncated, seen };
  }

  /**
   * Where the speech ends now: the newest entry's `seq`, or, with an empty buffer, the one before
   * the run's first, so that a read from there notices a restart.
   */
  private async end(signal: AbortSignal | undefined): Promise<Position> {
    const { bridge, buffer } = await this.deps.api.status({ signal });
    const seq = buffer.lastSeq ?? Math.max(0, Date.parse(bridge.startedAt) - 1);
    return { seq, run: bridge.startedAt };
  }

  /** Whether another run answers now than the one `from` is a position in. */
  private async restarted(
    { seq, run }: Position,
    signal: AbortSignal | undefined,
  ): Promise<boolean> {
    // From 0, everything of any run counts.
    if (run === undefined && seq === 0) return false;
    const { startedAt } = (await this.deps.api.status({ signal })).bridge;
    // Without the run it was read from: whether it lies before the one answering now.
    return run === undefined ? seq < Date.parse(startedAt) - 1 : startedAt !== run;
  }

  /**
   * Every entry with `seq > since` (of `session`, if given), across pages, and whether some of
   * them were already dropped from the bridge's full buffer.
   */
  private async fetchSince(
    since: number,
    { session, signal }: { session?: SessionRef | undefined; signal?: AbortSignal | undefined },
  ): Promise<{ entries: SpeechEntry[]; truncated: boolean }> {
    const entries: SpeechEntry[] = [];
    let truncated = false;
    let from = since;
    for (;;) {
      signal?.throwIfAborted();
      const page = await this.deps.api.listSpeech(
        { since: from, limit: MAX_PAGE, ...(session === undefined ? {} : { session }) },
        { signal },
      );
      entries.push(...page.entries);
      truncated ||= page.truncated;
      const last = page.entries.at(-1);
      if (!page.hasMore || last === undefined) return { entries, truncated };
      from = last.seq;
    }
  }

  /**
   * The session id a wait is limited to: `'current'` becomes the session current now, and stays
   * that one for the whole wait, even if another session starts meanwhile. `'active'` too, or no
   * limit when none is current.
   */
  private async resolveSession(
    ref: SessionRef | undefined,
    signal: AbortSignal | undefined,
  ): Promise<number | undefined> {
    if (ref !== 'current' && ref !== 'active') return ref;
    const { current } = (await this.deps.api.status({ signal })).session;
    if (ref === 'active') return current?.id;
    // The answer the bridge gives a read with `session=current`.
    if (!current) throw new BridgeHttpError(404, 'NOT_FOUND', 'No session is current');
    return current.id;
  }

  /**
   * Searches the entries after the cursor (or `options.since`) until `step` returns a result:
   * first the buffer, then the live feed. Rejects with {@link SpeechTimeoutError} (and the speech
   * seen) after `options.timeout`, but only once a read of the buffer after that time found no
   * match: if the buffer can't be read, with that error.
   */
  private async search<T>(
    options: WaitOptions,
    step: (entries: SpeechEntry[]) => T | undefined,
    failure: string | (() => string),
  ): Promise<T> {
    const { clock } = this.deps;
    const timeout = duration('timeout', options.timeout ?? DEFAULTS.timeout);
    const deadline = clock.now() + timeout;
    const since = options.since ?? this.cursor();
    const { signal } = options;
    signal?.throwIfAborted();
    const session = await this.resolveSession(options.session, signal);
    const seen: SpeechEntry[] = [];
    let last = since;
    // Speech dropped from the bridge's full buffer before it was read: the match may have been
    // among it. Only a failure says so; a match found anyway is a match.
    let truncated = false;
    const consume = (entries: SpeechEntry[]) => {
      last = entries.at(-1)?.seq ?? last;
      remember(seen, entries.filter(isSpeech));
      return step(entries);
    };
    const read = async () => {
      const buffered = await this.fetchSince(last, { session, signal });
      truncated ||= buffered.truncated;
      return consume(buffered.entries);
    };
    // Speech that is already there is found without opening the live feed.
    const readAt = clock.now();
    let result = await read();
    // Only a read that started when the time was up shows that the match wasn't said.
    if (result === undefined && readAt < deadline) {
      const left = deadline - clock.now();
      if (left > 0) {
        result = await this.follow(
          { since: last, session, signal },
          left,
          (entry) => consume([entry]),
          () => (truncated = true),
        );
      }
      result ??= await read();
    }
    if (result !== undefined) return result;
    const message = typeof failure === 'string' ? failure : failure();
    throw new SpeechTimeoutError(`${message} within ${timeout} ms`, seen, truncated);
  }

  /**
   * Reads the live feed from `since` and hands each entry to `onEntry` until it returns a result,
   * or the timer (first set to `ms`, `onEntry` may set it again) runs out: then `undefined`.
   * `onTruncated`: a reconnect's replay found entries already dropped from the bridge's buffer.
   * Rejects with the reason when `from.signal` aborts.
   */
  private async follow<T>(
    from: { since: number; session?: number | undefined; signal?: AbortSignal | undefined },
    ms: number,
    onEntry: (entry: SpeechEntry, timer: Timer) => T | undefined,
    onTruncated?: () => void,
  ): Promise<T | undefined> {
    const { api, clock } = this.deps;
    const { signal } = from;
    signal?.throwIfAborted();
    const feed = new AbortController();
    const giveUp = () => feed.abort();
    signal?.addEventListener('abort', giveUp, { once: true });
    const timer = new Timer(clock, () => feed.abort());
    timer.set(ms);
    try {
      const events = speechEvents(
        { api, clock },
        { since: from.since, session: from.session, signal: feed.signal },
      );
      for await (const event of events) {
        if (event.type === 'truncated') onTruncated?.();
        if (event.type === 'entry') {
          const result = onEntry(event.entry, timer);
          if (result !== undefined) return result;
        }
      }
      signal?.throwIfAborted();
      return undefined; // the timer ran out
    } finally {
      timer.stop();
      feed.abort();
      signal?.removeEventListener('abort', giveUp);
    }
  }

  /** {@link Clock.sleep} that rejects with the signal's reason. */
  private async pause(ms: number, signal: AbortSignal | undefined): Promise<void> {
    try {
      await this.deps.clock.sleep(ms, signal);
    } catch (error) {
      signal?.throwIfAborted();
      throw error;
    }
  }
}

/** A timeout that can be set again: the last {@link set} wins. */
class Timer {
  #controller: AbortController | undefined;

  constructor(
    private readonly clock: Clock,
    private readonly onTimeout: () => void,
  ) {}

  /** Calls `onTimeout` in `ms` (now if `ms <= 0`), unless set again or stopped before. */
  set(ms: number): void {
    this.stop();
    const controller = new AbortController();
    this.#controller = controller;
    this.clock.sleep(Math.max(0, ms), controller.signal).then(this.onTimeout, () => {
      // stopped or set again
    });
  }

  stop(): void {
    this.#controller?.abort();
  }
}

/** The 400 of a bridge that doesn't know the `session` parameter of the request. */
function refusesParameter(error: BridgeHttpError): boolean {
  return (
    error.status === 400 &&
    error.details?.['field'] === 'session' &&
    error.message.includes('unknown query parameter')
  );
}

/** A place in the speech: a `seq`, and the bridge run (`startedAt`) it was read from, if known. */
interface Position {
  seq: number;
  run?: string;
}

function describe(match: SpeechMatch): string {
  if (typeof match === 'string') return JSON.stringify(match);
  if (match instanceof RegExp) return String(match);
  return 'the predicate';
}
